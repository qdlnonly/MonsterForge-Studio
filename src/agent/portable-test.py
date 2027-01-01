"""Run the *packaged* agent offline via stdio. No Python modules are needed by the app."""
import base64
import json
from pathlib import Path
import subprocess


def verify_agent(tree: Path, qa: Path, env: dict):
    folder = qa/'Звуки для игры'
    cli = tree/'MonsterForge-Agent.cmd'
    flags = subprocess.CREATE_NO_WINDOW

    def execute(*args, stdin=None):
        completed = subprocess.run([cli, *args, '--workspace', folder], env=env, cwd=qa,
                                   input=stdin, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                   creationflags=flags, timeout=90)
        if completed.returncode:
            raise RuntimeError(completed.stderr.decode('utf-8', 'replace'))
        return json.loads(completed.stdout.decode('utf-8'))

    def example(name):
        return tree/'AgentExamples'/(name+'.json')

    config = execute('config')
    client = config['claude']['mcpServers']['monsterforge']
    assert client['command'] == str(tree/'MonsterForge.exe')
    assert all(x in config['codex'] for x in ('mcp_servers.monsterforge', 'ELECTRON_RUN_AS_NODE', 'cli.cjs'))
    assert client['args'][-1] == str(folder) and client['env'] == {'ELECTRON_RUN_AS_NODE': '1'}
    assert execute('catalog', '--request', example('catalog'))['total']
    preview = execute('preview', '--stdin', stdin=example('simple-preview').read_bytes())
    assert preview['analysis']['seconds'] == .09 and not folder.exists()
    layered = execute('export', '--request', example('layers'))
    assert layered['count'] == 1
    buttons = execute('export', '--request', example('buttons'))
    assert buttons['count'] == 2

    def exchange(requests):
        payload = ''.join(json.dumps(msg, ensure_ascii=False)+'\n' for msg in requests)
        completed = subprocess.run([client['command'], *client['args']], input=payload.encode('utf-8'),
                                   stdout=subprocess.PIPE, stderr=subprocess.PIPE, cwd=qa,
                                   env=dict(env, **client['env']), timeout=180, creationflags=flags)
        assert completed.returncode == 0, completed.stderr
        # A stray stdout log line would break MCP clients.
        return [json.loads(line) for line in completed.stdout.decode('utf-8').splitlines()]

    def rpc(i, method, params):
        msg = dict(jsonrpc='2.0', method=method, params=params)
        if i is not None:
            msg['id'] = i
        return msg

    def call(i, name, args):
        return rpc(i, 'tools/call', dict(name='mf_'+name, arguments=args))

    legacy = exchange([
        rpc(1, 'initialize', dict(protocolVersion='2025-11-25', capabilities={},
                                  clientInfo=dict(name='studio-test', version='1'))),
        rpc(None, 'notifications/initialized', {}),
        rpc(2, 'tools/list', {}),
        call(3, 'inspect', dict(project=layered['project'])),
        call(4, 'preview', json.loads(example('loop').read_bytes())),
        call(5, 'series', json.loads(example('steps').read_bytes())),
        call(6, 'export', dict(recipe={'scene': 'night-brook'}, rate=48000, bits=24)),
        call(7, 'preview', dict(recipe={'project': '../outside.forge'})),
        rpc(8, 'ping', {})
    ])
    assert [r['id'] for r in legacy] == list(range(1, 9))
    data = [r['result'] for r in legacy]
    assert data[0]['serverInfo']['name'] == 'monsterforge-studio'
    assert len(data[1]['tools']) == 9
    assert len(data[2]['structuredContent']['selected']['layers']) == 2
    assert base64.b64decode(data[3]['content'][1]['data'])[:4] == b'RIFF'
    batch = data[4]['structuredContent']
    assert len(batch['files']) == 30
    loop = data[5]['structuredContent']
    assert loop['files'][0]['loop']
    assert data[6]['isError']
    modern = {'_meta': {'io.modelcontextprotocol/protocolVersion': '2026-07-28',
                        'io.modelcontextprotocol/clientCapabilities': {}}}
    messages = exchange([rpc(1, 'server/discover', modern), rpc(2, 'tools/list', modern),
                         rpc(3, 'resources/list', modern), rpc(4, 'prompts/list', modern)])
    assert all(r['result']['resultType'] == 'complete' for r in messages)
    assert all(r['result']['ttlMs'] >= 0 and r['result']['cacheScope'] == 'private' for r in messages)
    assert len(messages[2]['result']['resources']) == 5
    assert len(messages[3]['result']['prompts']) == 2
    # The offline editor will re-render every file and compare the bytes.
    fixtures = []
    for item in (layered, buttons, batch, loop):
        fixtures.append(dict(project=str(folder/item['project']),
                             waves=[str(folder/one['file']) for one in item['files']],
                             rate=item['rate'], bits=item['bits']))
    (qa/'agent-check.json').write_text(json.dumps(fixtures), encoding='utf-8')
    print('PASS portable CLI with restricted PATH, both MCP protocol generations over stdio, 34 WAV and 4 projects', flush=True)
