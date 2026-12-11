import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const workflow=readFileSync(new URL('../../.github/workflows/ci.yml',import.meta.url),'utf8');
const composite=readFileSync(new URL('../../.github/actions/container-checks/action.yml',import.meta.url),'utf8');
function job(name){
  const m=workflow.match(new RegExp('^  '+name+':\\n([\\s\\S]*?)(?=^  [a-z][a-z-]*:\\n|$(?![\\s\\S]))','m'));
  assert.ok(m,'Missing job '+name);return m[1];
}
test('only protected delivery and channel writers have registry write permissions',()=>{
  for(const name of ['pr-classify','pr-fast-shadow','test','container','pr-gate','delivery-plan','verify'])
    assert.doesNotMatch(job(name),/packages: write|id-token: write|attestations: write/);
  assert.match(job('delivery'),/needs\.test\.result == 'success'/);
  assert.match(job('delivery'),/needs\.delivery-plan\.result == 'success'/);
  assert.match(job('channel'),/needs\.verify\.result == 'success'/);
  assert.match(job('delivery-plan'),/github\.ref == 'refs\/heads\/develop'/);
  assert.doesNotMatch(workflow,/direct-prepare:|v2-gate:|announce:|candidate\.tar/);
  assert.match(workflow,/native-delivery/);
  assert.match(workflow,/cancel-in-progress: \$\{\{ github.event_name == 'pull_request' \}\}/);
});
test('full exact PR gate fails every missing, failed, skipped or mismatched check',()=>{
  const shell=job('pr-gate').split('        run: |\n')[1].split('\n').map(l=>l.replace(/^ {10}/,'')).join('\n');
  const head='a'.repeat(40), env={CLASS_RESULT:'success',FAST_RESULT:'success',TEST_RESULT:'success',CONTAINER_RESULT:'success',
    HEAD_SHA:head,FAST_SHA:head,TEST_SHA:head,CONTAINER_SHA:head};
  const run=delta=>spawnSync('bash',['-c',shell],{env:{...process.env,...env,...delta}}).status;
  assert.equal(run({}),0);
  for(const k of ['CLASS_RESULT','FAST_RESULT','TEST_RESULT','CONTAINER_RESULT'])
    for(const result of ['failure','skipped','cancelled',''])assert.notEqual(run({[k]:result}),0);
  for(const k of ['HEAD_SHA','FAST_SHA','TEST_SHA','CONTAINER_SHA'])assert.notEqual(run({[k]:'b'.repeat(40)}),0);
});
test('full reports and required functional checks remain; build is shared, push is not',()=>{
  for(const check of ['pnpm test','pnpm audit --prod --json','PDF and OCR tools (required)','sync-upstream.mjs --check-release'])
    assert.ok(job('test').includes(check),check);
  for(const check of ['pnpm typecheck','pnpm lint','pnpm i18n:check','pnpm build','mcp-attachments-browser.ts'])
    assert.ok(job('pr-fast-shadow').includes(check),check);
  assert.match(composite,/severity: UNKNOWN,LOW,MEDIUM,HIGH,CRITICAL/);
  assert.match(composite,/ignore-unfixed: 'false'/);
  assert.match(composite,/load: true[\s\S]*push: false/);
  assert.doesNotMatch(composite,/docker push|attest-build-provenance/);
  assert.match(job('container'),/\.\/\.github\/actions\/container-checks/);
  assert.match(job('delivery'),/\.\/\.github\/actions\/container-checks/);
  assert.match(job('delivery'),/docker push "\$tag"/);
  assert.match(job('pr-classify'),/github.event.pull_request.base.sha/);
});

test('main remains strict and the historical archive qualification is develop-transition-only',()=>{
  assert.match(job('pr-classify'),/if \[ "\$BRANCH" = main \]; then[\s\S]*echo "mode=strict"/);
  assert.match(job('pr-classify'),/\.expires_at > \$now/);
  assert.match(job('container'),/github\.base_ref == 'develop' && steps\.revision\.outputs\.mode == 'strict'/);
  assert.match(job('container'),/git show "\$BASE:scripts\/downstream\/direct-archive.py"/);
  assert.match(job('delivery'),/test "\$MODE" = native/);
});

test('native identity distinguishes tested local image from registry config and actual pushed root',()=>{
  assert.match(job('delivery'),/EXPECTED_LOCAL_ID:/);
  assert.match(job('delivery'),/PUSH_DIGEST:/);
  assert.match(job('verify'),/\.Metadata\.ImageID security-evidence\/trivy\.json\)" = "\$LOCAL_ID"/);
  assert.match(composite,/no-cache-filters: runtime/);
});

test('native writers require a fresh run, not inherited failed-job reruns',()=>{
  for(const name of ['delivery','channel'])assert.match(job(name),/github\.run_attempt == 1/);
  assert.match(job('delivery-plan'),/test "\$GITHUB_RUN_ATTEMPT" = 1/);
});

test('transition semantics execute trusted base only, after matching locked dependency inputs',()=>{
  const body=job('test');
  assert.match(body,/name: Evaluate immutable base semantics \(Schema 3 transition only\)\n\s+if: github\.event_name == 'pull_request' && github\.base_ref == 'develop' && steps\.revision\.outputs\.mode == 'strict'/);
  assert.match(body,/git worktree add --detach "\$legacy" "\$BASE"/);
  assert.match(body,/git diff --exit-code "\$BASE" "\$HEAD_SHA" -- package\.json pnpm-lock\.yaml/);
  assert.match(body,/cd "\$legacy"[\s\S]*node --test scripts\/downstream\/semantic-classifier\.postinstall\.mjs[\s\S]*node scripts\/downstream\/semantic-classifier\.mjs "\$BASE" "\$HEAD_SHA"/);
});
