import {
  assertBlockMap,
  bundledBindings,
  documentedBase,
} from '../../../packages/vscode-extension/test/helpers/declaration-fixture.js';
import {
  appendFile,
  readdir,
  readFile,
  writeFile,
  copyFile,
  mkdir,
  mkdtemp,
  realpath,
} from 'node:fs/promises';
import {unopenedElements} from './typing-fixture.js';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {base, bundleBase, fixture} from '../../helpers/declaration-metadata.js';
import {
  configure,
  extensionRoot,
  installExtensions,
  runSourceTests,
  nativePreview,
  releaseDesktopRoot,
  repository,
  testHost,
} from '../../../packages/vscode-extension/test/helpers/native-preview.js';

const root = await realpath(await mkdtemp(join(tmpdir(), 'declaration-maps-')));
try {
  const mapped = process.argv.includes('--mapped');
  const native = await nativePreview();
  const extended =
    mapped && !process.env.MAP_REPORT && !process.argv.includes('--baseline');
  const navigationTemplate = mapped && !!process.env.MAP_REPORT;
  const app = await fixture(root, {
    navigationTemplate,
    ...(extended && {
      baseSource: documentedBase(base).replace(
        "  plain = '';",
        `  plain = '';
  @property({type: Boolean, attribute:'is-disabled'}) disabled = false;
  get count(){return 1;}
  async refresh(){return 1;}`
      ),
    }),
    count: 2,
    declarationMap: mapped,
    runtime: mapped,
    peer: true,
  });
  if (navigationTemplate) await unopenedElements(root);
  if (extended) {
    await bundleBase(join(root, 'library/dist/base.js'));
    await assertBlockMap(join(root, 'library'));
    const file = join(app, 'view.ts');
    const text = await readFile(file, 'utf8');
    await writeFile(
      file,
      text.replace(
        '`;',
        [
          bundledBindings,
          '<x-direct ?is-disabled=${true} .refresh=${null} .count=${1} @reset=${null}></x-direct>',
          '<x-direct .newField=${1} variant-name="compact"></x-direct>',
          '<x-direct ></x-direct>`;',
        ].join('\n')
      )
    );
  }
  const flags = await installExtensions(root, native);
  await configure(
    join(root, 'profile'),
    join(repository, 'node_modules/typescript')
  );
  const timing = process.env.TS_API_TIMING_DIR ?? '';
  await runSourceTests({
    ...testHost(native.executable, [app, ...flags], false),
    extensionDevelopmentPath: timing ? await observed() : extensionRoot,
    extensionTestsPath: join(import.meta.dirname, '../../editor/map-driver.ts'),
    extensionTestsEnv: {
      MAP_NODE: process.execPath,
      MAP_REPO: repository,
      MAP_SOURCE: mapped && !process.argv.includes('--baseline') ? '1' : '0',
      MAP_REPORT: process.env.MAP_REPORT ?? '',
      TS_API_TIMING_DIR: timing,
      MAP_LAUNCH: String(performance.timeOrigin + performance.now()),
    },
  });
} finally {
  await releaseDesktopRoot(root);
}

/** Observe only the disposable copy used by the counter profile. */
async function observed() {
  const target = join(root, 'observed');
  await mkdir(join(target, 'dist'), {recursive: true});
  await copyFile(
    join(extensionRoot, 'package.json'),
    join(target, 'package.json')
  );
  for (const file of await readdir(join(extensionRoot, 'dist'))) {
    if (file === 'index.js' || file.endsWith('.json')) {
      await copyFile(
        join(extensionRoot, 'dist', file),
        join(target, 'dist', file)
      );
    }
  }

  await appendFile(
    join(target, 'dist/index.js'),
    `
    const mapWork = {canonicalReads:0,canonicalBytes:0,maps:0,sources:0,bytes:0,decodes:0,syntax:0,releases:0,projects:0};
    const parseSource = API.prototype.createSourceFile;
    API.prototype.createSourceFile = async function (...args) {
      const lease = await parseSource.apply(this,args);
      mapWork.syntax++;
      const dispose = lease.dispose.bind(lease);
      lease.dispose = async () => { await dispose(); mapWork.releases++; };
      return lease;
    };
    const prepare = ServerConnectionImpl.prototype.openProject;
    ServerConnectionImpl.prototype.openProject = function (...args) {
      this.mapWork = mapWork;
      mapWork.projects++;
      return prepare.apply(this,args);
    };
    if(typeof NavigationFiles !== 'undefined') {
      const readText = NavigationFiles.prototype.readText;
      NavigationFiles.prototype.readText = async function (input,...args) {
        const value = await readText.call(this,input,...args);
        const file = typeof input === 'string' ? input : input.file;
        mapWork[file.endsWith('.map')?'maps':'sources']++;
        mapWork.bytes += Buffer.byteLength(value);
        return value;
      };
      if (typeof NavigationFiles.prototype.decode === 'function') {
        const decode = NavigationFiles.prototype.decode;
        NavigationFiles.prototype.decode = function(...args) {
          mapWork.decodes++;
          return decode.apply(this,args);
        };
      } else {
        const readDisk = NavigationFiles.prototype.readDisk;
        if (typeof readDisk !== 'function') throw new Error('Missing canonical read observation');
        NavigationFiles.prototype.readDisk = async function(input,options) {
          const bytes = await readDisk.call(this,input,options);
          if ('expectedBytes' in options) {
            mapWork.canonicalReads++;
            mapWork.canonicalBytes += bytes.byteLength;
          }
          return bytes;
        };
        const originalDecode = decodeMap;
        decodeMap = function(...args) {
          mapWork.decodes++;
          return originalDecode(...args);
        };
      }
    }
  `
  );
  return target;
}
