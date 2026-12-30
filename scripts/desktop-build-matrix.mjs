const targets = [
  {
    name: 'windows-x64',
    os: 'windows-latest',
    target: 'x86_64-pc-windows-gnu',
    toolchain: 'stable-x86_64-pc-windows-gnu',
    msystem: 'UCRT64',
    host_bin: 'ucrt64\\bin',
    target_bin: 'ucrt64\\bin',
    plugin_bin: 'ucrt64\\bin',
    msys_packages: [
      'mingw-w64-ucrt-x86_64-bzip2',
      'mingw-w64-ucrt-x86_64-cmake',
      'mingw-w64-ucrt-x86_64-gcc',
      'mingw-w64-ucrt-x86_64-lz4',
      'mingw-w64-ucrt-x86_64-ninja',
      'mingw-w64-ucrt-x86_64-pkgconf',
      'mingw-w64-ucrt-x86_64-zlib',
      'make',
      'tar',
    ].join(' '),
    bundles: 'nsis',
    artifact: 'ProxmarkStudio-windows-x64',
    paths: [
      'src-tauri/target/x86_64-pc-windows-gnu/release/bundle/nsis/*.exe',
      'src-tauri/target/x86_64-pc-windows-gnu/release/ProxmarkStudio-windows-x64-portable.zip',
    ].join('\n'),
  },
  {
    name: 'linux-x64',
    os: 'ubuntu-22.04',
    target: 'x86_64-unknown-linux-gnu',
    toolchain: 'stable',
    bundles: 'appimage,deb',
    artifact: 'ProxmarkStudio-linux-x64',
    paths: [
      'src-tauri/target/x86_64-unknown-linux-gnu/release/bundle/appimage/*.AppImage',
      'src-tauri/target/x86_64-unknown-linux-gnu/release/bundle/deb/*.deb',
    ].join('\n'),
  },
];

const buildWindows = process.env.BUILD_WINDOWS === 'true';
const buildLinux = process.env.BUILD_LINUX === 'true';
const include = targets.filter((target) =>
  (target.name.startsWith('windows-') && buildWindows) ||
  (target.name.startsWith('linux-') && buildLinux),
);
process.stdout.write(JSON.stringify({ include }));
