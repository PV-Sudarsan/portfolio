import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** The newest Chromium that Playwright has downloaded, if any. */
export function browserPath() {
  const base = join(homedir(), '.cache/ms-playwright');
  for (const d of existsSync(base) ? readdirSync(base).sort().reverse() : []) {
    for (const p of ['chrome-headless-shell-linux64/chrome-headless-shell', 'chrome-linux64/chrome', 'chrome-linux/headless_shell', 'chrome-linux/chrome']) {
      if (existsSync(join(base, d, p))) return join(base, d, p);
    }
  }
  return undefined;
}

/** Some machines lack a few system libraries the browser needs. README.md explains the local copies in .preview/syslibs. */
export function useLocalLibs(root) {
  const libs = join(root, '.preview/syslibs/root/usr/lib/x86_64-linux-gnu');
  if (existsSync(libs)) process.env.LD_LIBRARY_PATH = [libs, process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');
}

/**
 * How the browser draws 3D without a graphics card. Mesa's renderer is about three times as fast as the one inside the browser.
 * RENDERER=swiftshader asks for that one instead: the two round numbers differently, and now and then a second opinion is worth the wait.
 */
export function drawArgs(root) {
  const local = join(root, '.preview/syslibs/root/usr');
  const drivers = '/usr/lib/x86_64-linux-gnu/dri';
  const mesa = existsSync(join(drivers, 'swrast_dri.so')) && existsSync(join(local, 'lib/x86_64-linux-gnu/libEGL_mesa.so.0'));
  if (!mesa || process.env.RENDERER === 'swiftshader') return ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  Object.assign(process.env, {
    __EGL_VENDOR_LIBRARY_DIRS: join(local, 'share/glvnd/egl_vendor.d'),
    LIBGL_DRIVERS_PATH: drivers,
    LIBGL_ALWAYS_SOFTWARE: '1',
    EGL_PLATFORM: 'surfaceless',
    GALLIUM_DRIVER: 'llvmpipe',
    MESA_SHADER_CACHE_DIR: join(root, '.preview/syslibs'), // the copies of this project share it
  });
  return ['--use-gl=angle', '--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'];
}
