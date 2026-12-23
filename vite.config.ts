import react from '@vitejs/plugin-react'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

/** The tone maps in src/nature/spectral.ts and src/nature/sky-model.ts follow Khronos's reference PBR Neutral code. */
const KHRONOS = `
----- Khronos PBR Neutral tone mapper (src/nature/spectral.ts and src/nature/sky-model.ts, adapted) -----

Copyright 2024 The Khronos Group Inc.
https://github.com/KhronosGroup/ToneMapping

Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file except in compliance with
the License. You may obtain a copy of the License at http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software distributed under the License is distributed on
an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the License for the
specific language governing permissions and limitations under the License.
`

/** Data behind Now: time-zone places (public domain) and, only when asked for, today's weather (CC BY 4.0). */
const PLACE_AND_WEATHER = `
----- tz database zone.tab (src/nature/zones.ts) -----

The time-zone places come from the tz database's zone.tab (IANA). The file is in the public domain (Arthur David Olson,
Paul Eggert and contributors).

----- Open-Meteo (weather, fetched only when you choose "Add today's weather") -----

Weather data by Open-Meteo.com, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Your place is
rounded to 0.1° before it is sent.
`

/** Writes third-party-notices.txt beside the site: the licence of every package the bundles use, and of color-engine and voronoi-studio. */
function notices(): Plugin {
  return {
    name: 'third-party-notices',
    apply: 'build',
    generateBundle(_, bundle) {
      const dirs = new Set<string>()
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue
        for (const raw of Object.keys(chunk.modules)) {
          const id = raw.replace(/^\0/, '').split('?')[0]
          const at = id.lastIndexOf('/node_modules/')
          if (at < 0) continue
          const rest = id.slice(at + 14).split('/')
          dirs.add(id.slice(0, at + 14) + (rest[0].startsWith('@') ? `${rest[0]}/${rest[1]}` : rest[0]))
        }
      }
      const parts = ['Color Studio uses these open-source projects.\n', '\n----- color-engine (vendor/color-engine) -----\n\n' + readFileSync('vendor/color-engine/LICENSE', 'utf8'), '\n----- voronoi-studio (vendor/voronoi-studio, its Voronoi engine) -----\n\n' + readFileSync('vendor/voronoi-studio/LICENSE', 'utf8'), KHRONOS, PLACE_AND_WEATHER]
      for (const dir of [...dirs].sort()) {
        const p = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { name: string; version: string; license?: string }
        const file = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'license', 'LICENCE'].map((f) => join(dir, f)).find((f) => existsSync(f))
        if (!file) this.error(`${p.name} has no licence file: add its notice by hand.`)
        parts.push(`\n----- ${p.name} ${p.version} (${p.license ?? 'see its package'}) -----\n\n${readFileSync(file, 'utf8')}`)
      }
      this.emitFile({ type: 'asset', fileName: 'third-party-notices.txt', source: parts.join('') })
    },
  }
}

export default defineConfig({
  // Relative asset paths, so the built site works from a GitHub Pages subfolder, another host or a custom domain.
  base: './',
  plugins: [react(), notices()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // three.js gets its own chunk (about 140 kB gzipped), shared by the views that draw in 3D and loaded only when one is shown.
  // Voronoi Studio's random numbers are needed on the first page, so they sit with the engine: anywhere else they would pull
  // the whole Voronoi chunk (23 kB) into the first load.
  build: { chunkSizeWarningLimit: 600, rollupOptions: { output: { manualChunks: (id) => (id.includes('/node_modules/three/') ? 'three' : /\/node_modules\/(react|react-dom|scheduler)\//.test(id) ? 'react' : id.includes('/vendor/color-engine/') || id.includes('/voronoi/random') ? 'engine' : /\/vendor\/voronoi-studio\/|\/node_modules\/(clipper2-ts|d3-delaunay|delaunator|robust-predicates)\//.test(id) ? 'voronoi' : undefined) } } },
  // GitHub's test machine is about four times slower than a laptop, and the growing patterns run for seconds.
  test: { testTimeout: 30_000, environment: 'node', exclude: ['node_modules/**', 'dist/**', 'local/**', 'vendor/**'] },
})
