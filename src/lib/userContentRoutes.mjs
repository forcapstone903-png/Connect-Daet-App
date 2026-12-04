const USER_CONTENT_ROUTE_PAIRS = [
  ['/info/visitor/events', '/info/user/events'],
  ['/info/visitor/forum', '/info/user/forums'],
  ['/info/visitor/tourist-spots', '/info/user/tourist-spots'],
]

export function getUserContentPath(pathname) {
  for (const [visitorPath, userPath] of USER_CONTENT_ROUTE_PAIRS) {
    if (pathname === visitorPath || pathname.startsWith(`${visitorPath}/`)) {
      return `${userPath}${pathname.slice(visitorPath.length)}`
    }
  }

  return null
}
