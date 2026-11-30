import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../', import.meta.url));
const dist = join(web, 'dist');
const sources = ['Launcher.cs', 'LocalFiles.cs'].map(name => join(web, 'desktop', name));
const icon = resolve(web, '../assets/watch.ico');

function run(file, args, options = {}) {
  const result = spawnSync(file, args, { stdio:'inherit', windowsHide:true, ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${file} failed (exit ${result.status})`);
}
async function listFiles(folder, prefix = '') {
  const result = [];
  for (const entry of await readdir(folder, {withFileTypes:true})) {
    const name = prefix + entry.name;
    if (entry.isDirectory()) result.push(...await listFiles(join(folder, entry.name), name + '/'));
    else if (entry.isFile()) result.push(name);
  }
  return result.sort();
}

if (process.platform !== 'win32') throw new Error('Windows 桌面启动器需在 Windows 上构建；网页版使用 npm run build。');
if (!existsSync(join(dist, 'index.html'))) throw new Error('未找到 dist/index.html，请先执行 npm run build。');
const compiler = ['Framework64','Framework'].map(arch => join(process.env.WINDIR, 'Microsoft.NET',arch,'v4.0.30319','csc.exe')).find(existsSync);
if (!compiler) throw new Error('找不到 Windows .NET Framework 4.x C# 编译器。');

// A content-addressed staging directory keeps a running copy and earlier builds intact.
const hash = createHash('sha256');
const names = await listFiles(dist);
for (const name of names) { hash.update(name); hash.update(await readFile(join(dist,name))); }
for (const file of [...sources, icon, fileURLToPath(import.meta.url)]) hash.update(await readFile(file));
const id = hash.digest('hex').slice(0,12);
const out = join(web, 'desktop-out'), folder = join(out, 'Windows-' + id);
await mkdir(out, {recursive:true});
const exe = join(folder, '沧海桑田.exe');
const readme = [
  '沧海桑田 · 网页桌面版',
  '请先解压整个文件夹，再双击“沧海桑田.exe”。运行环境为 Windows 10/11、Microsoft Edge 和 .NET Framework 4.x。',
  '程序从本机加载 game 目录，启动和游玩均可断网。关闭农场窗口即可退出。',
  '进度保存在当前 Windows 用户专用的 Edge 配置目录 %LOCALAPPDATA%\\CanghaiFarmWeb\\Profile，更新时请保留此目录。',
  '如要换到普通浏览器或其他设备，请从游戏设置导出存档，再在目标设备导入。',
].join('\r\n');
if (!existsSync(folder)) {
  const stage = await mkdtemp(join(out, '.assembling-'));
  try {
    for (const name of names) {
      const target = join(stage,'game',name);
      await mkdir(dirname(target), {recursive:true});
      if (name === 'index.html') {
        const html = await readFile(join(dist,name),'utf8');
        const desktopHtml = html.replace('</title>', ' · 本地版 ' + id.slice(0,8) + '</title>\n  <meta name="canghai-desktop" content="' + id + '"/>');
        await writeFile(target,desktopHtml,'utf8');
      } else {
        await cp(join(dist,name),target);
      }
    }
    const launcher = join(stage,'沧海桑田.exe');
    run(compiler, ['/nologo','/target:winexe','/optimize+','/platform:anycpu','/codepage:65001',
      '/reference:System.Windows.Forms.dll','/win32icon:'+icon,'/out:'+launcher,...sources]);
    run(launcher, ['--self-test']);
    await writeFile(join(stage,'运行说明.txt'), readme, 'utf8');
    try { await rename(stage,folder); }
    catch (error) { if (!existsSync(exe)) throw error; } // Another build may have committed the same content.
  } finally {
    if (dirname(resolve(stage)) === resolve(out) && existsSync(stage)) await rm(stage, {recursive:true,force:true});
  }
} else run(exe, ['--self-test']);

const zip = join(out, '沧海桑田-Web-Windows.zip');
const temporary = join(out, 'Windows-' + id + '.' + process.pid + '.zip');
const powershell = join(process.env.WINDIR,'System32','WindowsPowerShell','v1.0','powershell.exe');
run(powershell, ['-NoProfile','-NonInteractive','-Command',
  "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::CreateFromDirectory($env:CANGHAI_PACKAGE_ROOT,$env:CANGHAI_PACKAGE_ZIP,[IO.Compression.CompressionLevel]::Optimal,$false)"],
  {env:{...process.env,CANGHAI_PACKAGE_ROOT:folder,CANGHAI_PACKAGE_ZIP:temporary}});
await rename(temporary,zip);
console.log('桌面包已通过静态资源与音频分段读取自检。\n' + exe + '\n' + zip);
