import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.kaijuan.reader',
  appName: '开卷',
  webDir: 'dist',
  android: { allowMixedContent: false },
}
export default config
