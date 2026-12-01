const path = require('node:path');
const { Architect } = require('@angular-devkit/architect');
const { WorkspaceNodeModulesArchitectHost } = require('@angular-devkit/architect/node');
const { workspaces, schema } = require('@angular-devkit/core');
const { NodeJsSyncHost, createConsoleLogger } = require('@angular-devkit/core/node');
const config = require('../tsconfig.booking-flow-spec.json');

async function run() {
  const root = path.resolve(__dirname, '..');
  const { workspace } = await workspaces.readWorkspace(root, workspaces.createWorkspaceHost(new NodeJsSyncHost()));
  const registry = new schema.CoreSchemaRegistry();
  registry.addPostTransform(schema.transforms.addUndefinedDefaults);
  const architect = new Architect(new WorkspaceNodeModulesArchitectHost(workspace, root), registry);
  const test = await architect.scheduleTarget({ project: 'MainSiteOcpio', target: 'test' }, {
    watch: false, browsers: 'ChromeHeadless', scripts: [], progress: false,
    tsConfig: 'tsconfig.booking-flow-spec.json', include: config.include.filter(file => file.endsWith('.spec.ts')),
  }, { logger: createConsoleLogger() });

  try {
    const result = await test.result;
    process.exitCode = result.success ? 0 : 1;
  } finally {
    await test.stop();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
