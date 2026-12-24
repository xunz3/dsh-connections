import { fileURLToPath } from 'node:url'
// Use the same inline icons as the packaged controls on pre-sprite Hosts.
export const inlineArtwork = {
  name: 'inline-artwork',
  setup(build) {
    build.onResolve({ filter: /^(@deepseek-ai\/dsh-client-ui-primitives|\.\/icons\/index\.tsx)$/ }, () => ({
      path: fileURLToPath(import.meta.resolve('native-artwork-021')),
    }))
  },
}
