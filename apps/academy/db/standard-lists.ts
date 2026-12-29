// What an entry of a workspace's own standards library is, and how long each of its
// texts may be. The database refuses more, and so does the form.
export const standardKinds = ["standard", "method"] as const

export const standardLengths = {
  code: 40,
  name: 120,
  usedFor: 200,
  text: 5000,
} as const
