import { fileURLToPath } from 'node:url'
// Use the same inline icons as the packaged controls on pre-sprite Hosts.
export const inlineArtwork = {
  name: 'inline-artwork',
  setup(build) {
    build.onResolve({ filter: /^\.\/icons\/index\.tsx$/ }, () => ({
      path: fileURLToPath(import.meta.resolve('@deepseek-ai/dsh-client-ui-primitives')),
    }))
  },
}
