import {
  evaluateModerationSubmission,
  isNearDuplicate,
  scanMedia,
} from './blogModerationService.mjs'

const SOCIAL_POST_TABLES = new Set(['info_user_posts', 'forum_threads'])

async function requireQuery(query, label) {
  const result = await query
  if (result.error) {
    const error = new Error(`${label}: ${result.error.message || 'database request failed'}`)
    error.cause = result.error
    throw error
  }
  return result
}

function getSocialDuplicates(client, table, excludedTable, excludedId, label) {
  let query = client.from(table)
    .select('title, content')
    .in('status', ['pending', 'active', 'published'])
    .order('created_at', { ascending: false })
    .limit(200)
  if (table === excludedTable) query = query.neq('id', excludedId)
  return requireQuery(query, label)
}

export async function processSocialPostModeration(client, {
  table,
  id,
  userId,
  title,
  content,
  images = [],
  videos = [],
}) {
  if (!SOCIAL_POST_TABLES.has(table)) throw new TypeError('Unsupported social post type.')

  const [settingsResult, contextResult, trustResult, blogDuplicates, postDuplicates, forumDuplicates] = await Promise.all([
    requireQuery(client.from('admin_app_settings').select('value').eq('id', 'moderation').maybeSingle(), 'Moderation settings lookup failed'),
    requireQuery(client.rpc('get_user_posting_context', {
      p_user_id: userId,
      p_excluded_table: table,
      p_excluded_id: id,
    }), 'Author history lookup failed'),
    requireQuery(client.from('user_trust_profiles').select('is_verified, auto_publish_override').eq('user_id', userId).maybeSingle(), 'Account trust lookup failed'),
    requireQuery(client.from('info_blogs').select('title, content').in('approval_status', ['pending', 'approved']).order('created_at', { ascending: false }).limit(200), 'Blog duplicate lookup failed'),
    getSocialDuplicates(client, 'info_user_posts', table, id, 'Community post duplicate lookup failed'),
    getSocialDuplicates(client, 'forum_threads', table, id, 'Forum topic duplicate lookup failed'),
  ])
  if (!contextResult.data) throw new Error('Author moderation context is unavailable.')

  const existingContent = [
    ...(blogDuplicates.data || []),
    ...(postDuplicates.data || []),
    ...(forumDuplicates.data || []),
  ]
  const duplicateContent = isNearDuplicate(`${title || ''} ${content || ''}`, existingContent)
  let mediaScan
  try {
    mediaScan = await scanMedia({ title, content, images, videos })
  } catch (error) {
    console.error('Social post media moderation check failed:', error)
    mediaScan = {
      available: false,
      safe: false,
      score: 0,
      flags: ['media_scan_unavailable'],
      reason: 'Media scanning failed; media submissions require human review.',
    }
  }

  const assessment = evaluateModerationSubmission({
    title,
    content,
    settings: settingsResult.data?.value || {},
    history: contextResult.data,
    duplicateContent,
    mediaScan,
    trustedAccount: trustResult.data?.is_verified === true
      && trustResult.data?.auto_publish_override === true,
  })
  const { data, error } = await client.rpc('complete_social_post_moderation', {
    p_content_table: table,
    p_content_id: id,
    p_user_id: userId,
    p_risk_score: assessment.score.score,
    p_risk_level: assessment.score.level,
    p_flags: assessment.score.flags,
    p_reason: assessment.reason,
    p_auto_publish: assessment.autoPublish,
    p_details: assessment.details,
  })
  if (error) throw error
  if (!data?.completed) throw new Error('Social post moderation could not be completed.')

  return {
    ...data,
    reason: data.reason || assessment.reason,
    riskScore: assessment.score.score,
    riskLevel: assessment.score.level,
    flags: assessment.score.flags,
  }
}
