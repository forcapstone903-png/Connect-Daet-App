'use client'

import { useParams } from 'next/navigation'
import UserContentPage from '@/app/(subsystems)/info/components/user/UserContentPage'

export default function UserContentCategoryPage() {
  const params = useParams()
  return <UserContentPage category={params?.category || ''} />
}
