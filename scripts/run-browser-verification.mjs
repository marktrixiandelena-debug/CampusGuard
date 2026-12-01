import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { build, preview } from 'vite'

const run = async (server, scripts) => {
  try {
    const { port } = server.httpServer.address()
    for (const [script, ...args] of scripts) {
      const child = spawn(process.execPath, ['scripts/'+script, 'http://127.0.0.1:'+port, ...args], { stdio: 'inherit' })
      const [code] = await once(child, 'exit')
      if (code !== 0) throw new Error(script+' failed')
    }
  } finally {
    await new Promise(resolve => server.httpServer.close(resolve))
  }
}

const host = '127.0.0.1'
const previewOptions = { host, port: 0, strictPort: true }
await run(await preview({ preview: previewOptions }), [['verify-dashboard.mjs', '--standard']])

const demoDir = '.verification/demo-dist'
await build({ mode: 'demo', build: { outDir: demoDir } })
await run(await preview({ build: { outDir: demoDir }, preview: previewOptions }), [['verify-dashboard.mjs', '--empty']])

const outDir = '.verification/seeded-dist'
await build({
  mode: 'demo',
  resolve: { alias: [{
    find: /^\.\/initial-records$/,
    replacement: fileURLToPath(new URL('./fixtures/deployment-demo-records.ts', import.meta.url)),
  }] },
  build: { outDir },
})
await run(
  await preview({ build: { outDir }, preview: previewOptions }),
  [['verify-dashboard.mjs'], ['verify-visitor-workflows.mjs']],
)

const standardDir = '.verification/standard-auth-dist'
await build({
  resolve: { alias: [{
    find: /^\.\/initial-records$/,
    replacement: fileURLToPath(new URL('./fixtures/standard-records.ts', import.meta.url)),
  }] },
  build: { outDir: standardDir },
})
await run(await preview({ build: { outDir: standardDir }, preview: previewOptions }), [['verify-auth.mjs']])
