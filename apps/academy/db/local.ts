// URL keeps the brackets on an IPv6 host.
const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"])

// Development data is only ever made or removed on this machine.
export function assertLocal(url: string, action: string) {
  const { hostname } = new URL(url)

  if (!localHosts.has(hostname)) {
    throw new Error(
      `Refusing to ${action} a database that is not local: ${hostname}`
    )
  }
}
