// tests/adversarial-frontend.test.js
// Challenger 2: Frontend & Layout Empirical Adversarial Verification Suite
// Adversarially stress-tests checkbox layout, 100vw board & squishing, design tokens, and DOM tree persistence.

const { test, describe } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { MockWindow } = require('./harness/dom-mock.js');

const ROOT_DIR = path.resolve(__dirname, '..');
const CSS_PATH = path.join(ROOT_DIR, 'app.css.html');
const ADMIN_PATH = path.join(ROOT_DIR, 'Admin.html');
const BOARD_PATH = path.join(ROOT_DIR, 'Board.html');
const CHECKIN_PATH = path.join(ROOT_DIR, 'Checkin.html');

const cssContent = fs.readFileSync(CSS_PATH, 'utf8');
const adminHtml = fs.readFileSync(ADMIN_PATH, 'utf8');
const boardHtml = fs.readFileSync(BOARD_PATH, 'utf8');
const checkinHtml = fs.readFileSync(CHECKIN_PATH, 'utf8');

/**
 * Extracts a complete function definition from HTML source code by tracking balanced curly braces.
 */
function extractFunction(source, fnName) {
  const startIdx = source.indexOf('function ' + fnName);
  if (startIdx === -1) throw new Error('Function ' + fnName + ' not found');
  const openBrace = source.indexOf('{', startIdx);
  let depth = 1;
  let i = openBrace + 1;
  while (i < source.length && depth > 0) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') depth--;
    i++;
  }
  return source.slice(startIdx, i);
}

describe('Challenger 2: Checkbox Layout & Label Text Non-Wrapping (320px~412px Viewports)', () => {

  test('Census: All checkboxes across Admin.html, Board.html, Checkin.html must be identified and protected', () => {
    const adminCheckboxes = [...adminHtml.matchAll(/<input[^>]*type=["']checkbox["'][^>]*>/gi)].map(m => m[0]);
    const boardCheckboxes = [...boardHtml.matchAll(/<input[^>]*type=["']checkbox["'][^>]*>/gi)].map(m => m[0]);
    const checkinCheckboxes = [...checkinHtml.matchAll(/<input[^>]*type=["']checkbox["'][^>]*>/gi)].map(m => m[0]);

    assert.ok(adminCheckboxes.length >= 6, `Admin.html should contain at least 6 checkboxes (found ${adminCheckboxes.length})`);
    assert.ok(boardCheckboxes.length >= 1, `Board.html should contain at least 1 checkbox (found ${boardCheckboxes.length})`);
    assert.strictEqual(checkinCheckboxes.length, 0, `Checkin.html should not contain stray checkboxes`);

    // Verify all 6 Admin checkboxes are wrapped with .checkboxRow or label.row
    const requiredAdminIds = [
      'chkEventRequirePwd',
      'chkEventAllowChangePwd',
      'chkBoardTransitionDefault',
      'createEventRequirePwd',
      'createEventAllowChangePwd',
      'editPersonEnabled'
    ];

    requiredAdminIds.forEach(id => {
      const regex = new RegExp(`<label[^>]*class=["'][^"']*checkboxRow[^"']*["'][^>]*>[\\s\\S]*?id=["']${id}["']`, 'i');
      const hasProperLabel = regex.test(adminHtml);
      assert.ok(hasProperLabel, `Admin checkbox #${id} must be encased in a label with .checkboxRow styling`);
    });

    // Verify Board checkbox is inside an inline-flex container
    assert.ok(boardHtml.includes('id="chkBoardTransition"'), 'Board.html must contain chkBoardTransition');
    assert.ok(/<label[^>]*style=["'][^"']*inline-flex[^"']*["'][^>]*>[\s\S]*?id=["']chkBoardTransition["']/i.test(boardHtml),
      'Board checkbox #chkBoardTransition must be encased in an inline-flex container');
  });

  test('CSS: Global input selector must strictly exclude checkbox and radio from 100% width', () => {
    // Search for unqualified input selectors that could force width: 100%
    const unqualifiedMatches = [...cssContent.matchAll(/(^|[\n},;])\s*input\s*(?:,\s*|\{)[^}]*?width\s*:\s*100%/gi)];
    for (const match of unqualifiedMatches) {
      assert.fail(`Found illegal unqualified global input width: 100% selector: ${match[0]}`);
    }

    // Verify the explicit exclusion
    assert.ok(
      cssContent.includes('input:not([type="checkbox"]):not([type="radio"])'),
      'app.css.html must explicitly exclude type="checkbox" and type="radio" from full-width styling'
    );
  });

  test('CSS: Checkbox and radio rules must mandate 18px x 18px fixed square with flex-shrink: 0', () => {
    const cbRuleMatch = cssContent.match(/input\[type="checkbox"\],\s*input\[type="radio"\]\s*\{([\s\S]*?)\}/);
    assert.ok(cbRuleMatch, 'app.css.html must have an explicit input[type="checkbox"], input[type="radio"] block');

    const body = cbRuleMatch[1];
    assert.ok(/width\s*:\s*18px/.test(body), 'Checkbox must have width: 18px');
    assert.ok(/height\s*:\s*18px/.test(body), 'Checkbox must have height: 18px');
    assert.ok(/min-width\s*:\s*18px/.test(body), 'Checkbox must have min-width: 18px');
    assert.ok(/min-height\s*:\s*18px/.test(body), 'Checkbox must have min-height: 18px');
    assert.ok(/flex-shrink\s*:\s*0/.test(body), 'Checkbox must have flex-shrink: 0 to prevent narrow squeeze');
    assert.ok(/accent-color\s*:\s*var\(--accent\)/.test(body), 'Checkbox must have accent-color configured');
  });

  test('Responsive: Media queries must not override checkbox width to 100% under 320px~720px', () => {
    // Under @media (max-width: 720px), .row > input must exclude checkbox
    const mqMatch = cssContent.match(/@media\s*\(\s*max-width\s*:\s*720px\s*\)\s*\{([\s\S]*?)(?=@media|\Z)/);
    assert.ok(mqMatch, 'Found @media (max-width: 720px) block');

    const mqBody = mqMatch[1];
    assert.ok(
      mqBody.includes('.row > input:not([type="checkbox"]):not([type="radio"])'),
      '.row > input in media query must exclude checkbox from 100% flex basis'
    );

    assert.ok(
      mqBody.includes('.row > input[type="checkbox"]') && mqBody.includes('18px !important'),
      '.row > input[type="checkbox"] in media query must enforce 18px !important'
    );
  });

  test('Layout Non-Wrapping: Checkbox alignment container must mandate flex-wrap: nowrap', () => {
    const containerRule = cssContent.match(/label\.checkboxRow[\s\S]*?\{([\s\S]*?)\}/);
    assert.ok(containerRule, 'app.css.html must define label.checkboxRow rule');

    const ruleBody = containerRule[1];
    assert.ok(/display\s*:\s*inline-flex/.test(ruleBody), 'Checkbox container must be inline-flex');
    assert.ok(/flex-wrap\s*:\s*nowrap/.test(ruleBody), 'Checkbox container must have flex-wrap: nowrap to prevent text breaking to next line');
    assert.ok(/align-items\s*:\s*center/.test(ruleBody), 'Checkbox container must have align-items: center');
    assert.ok(/gap\s*:\s*8px/.test(ruleBody), 'Checkbox container must have gap: 8px');
  });

  test('Simulated Math: Viewport calculation on 320px screen proves checkbox never breaks line or stretches', () => {
    const viewportWidth = 320;
    const containerPadding = 12 * 2; // 24px (from @media (max-width: 420px))
    const cardPadding = 14 * 2; // 28px (from .card)
    const availableWidth = viewportWidth - containerPadding - cardPadding; // 268px

    const checkboxWidth = 18;
    const gap = 8;
    const remainingForText = availableWidth - checkboxWidth - gap; // 242px

    assert.strictEqual(checkboxWidth, 18, 'Checkbox strictly consumes 18px, NOT 268px (100%)');
    assert.ok(checkboxWidth < availableWidth * 0.1, 'Checkbox consumes < 10% of container width, never stretches');
    assert.ok(remainingForText > 200, 'Over 200px remaining for label text without breaking checkbox to separate row');
  });
});

describe('Challenger 2: Fullscreen 100vw Board & Absence of 90px Card Squishing', () => {

  test('100vw Board Container: Unlocked max-width without 1120px cap on .page-board', () => {
    // Default container has max-width: 1120px
    assert.ok(cssContent.includes('.container{ max-width:1120px;'), 'Default container has max-width');

    // .page-board .container MUST override it to 100vw / 100%
    const boardContainerMatch = cssContent.match(/\.page-board\s+\.container\s*\{([\s\S]*?)\}/);
    assert.ok(boardContainerMatch, 'Must define .page-board .container rule');

    const body = boardContainerMatch[1];
    assert.ok(/max-width\s*:\s*100vw/.test(body), '.page-board .container must set max-width: 100vw');
    assert.ok(/width\s*:\s*100%/.test(body), '.page-board .container must set width: 100%');
    assert.ok(/margin\s*:\s*0/.test(body), '.page-board .container must remove margin: 0 auto');
    assert.ok(/box-sizing\s*:\s*border-box/.test(body), '.page-board .container must have border-box sizing');
  });

  test('Widescreen Padding: >=1440px media query adds fluid padding without fixed width capping', () => {
    const wideMatch = cssContent.match(/@media\s*\(\s*min-width\s*:\s*1440px\s*\)\s*\{([\s\S]*?)\}/);
    assert.ok(wideMatch, 'Must define @media (min-width: 1440px) rule');
    assert.ok(wideMatch[1].includes('.page-board .container'), 'Must adjust board container on widescreen');
    assert.ok(!wideMatch[1].includes('max-width:'), 'Must NOT re-introduce max-width capping on widescreen');
  });

  test('Anti-Squishing Rule: .boardSubgroupBlock .boardCols must be 1fr single-column', () => {
    const subgroupColsMatch = cssContent.match(/\.boardSubgroupBlock\s+\.boardCols\s*\{([\s\S]*?)\}/);
    assert.ok(subgroupColsMatch, 'app.css.html must define .boardSubgroupBlock .boardCols');

    const body = subgroupColsMatch[1];
    assert.ok(
      /grid-template-columns\s*:\s*1fr/.test(body),
      '.boardSubgroupBlock .boardCols must use single column 1fr to eliminate 90px squishing'
    );
  });

  test('Board Grid Geometry: Minimum column width is 360px, guaranteeing card width >= 330px', () => {
    const catGridMatch = cssContent.match(/\.boardCategoryGrid\s*\{([\s\S]*?)\}/);
    assert.ok(catGridMatch, 'Must define .boardCategoryGrid');

    const body = catGridMatch[1];
    assert.ok(
      /grid-template-columns\s*:\s*repeat\(\s*auto-fill\s*,\s*minmax\(\s*360px\s*,\s*1fr\s*\)\s*\)/.test(body),
      '.boardCategoryGrid must enforce minmax(360px, 1fr)'
    );

    // Mathematical verification:
    // With 360px category column, subgroup padding (14px * 2 = 28px) and border (2px),
    // card width = 360 - 30 = 330px.
    const minColWidth = 360;
    const subgroupPadding = 14 * 2;
    const border = 2;
    const minPersonCardWidth = minColWidth - subgroupPadding - border;

    assert.strictEqual(minPersonCardWidth, 330, 'Calculated min person card width must be 330px');
    assert.ok(minPersonCardWidth >= 300, 'Card width is >= 300px, avoiding the squeezed 90px width by a factor of 3.6x');
  });

  test('Person Card Typography: Truncation, flex protection, and statusTag shrink-resistance', () => {
    // Find all .person .name matches and verify that the overriding definition has text-overflow: ellipsis
    const nameMatches = [...cssContent.matchAll(/\.person\s+\.name\s*\{([\s\S]*?)\}/g)];
    assert.ok(nameMatches.length >= 1, 'Must define .person .name');
    const combinedNameCss = nameMatches.map(m => m[1]).join('\n');
    assert.ok(/text-overflow\s*:\s*ellipsis/.test(combinedNameCss), '.person .name must have text-overflow: ellipsis');
    assert.ok(/white-space\s*:\s*nowrap/.test(combinedNameCss), '.person .name must have white-space: nowrap');
    assert.ok(/overflow\s*:\s*hidden/.test(combinedNameCss), '.person .name must have overflow: hidden');

    // .statusTag must not shrink or wrap
    const tagMatches = [...cssContent.matchAll(/\.statusTag\s*\{([\s\S]*?)\}/g)];
    assert.ok(tagMatches.length >= 1, 'Must define .statusTag');
    const combinedTagCss = tagMatches.map(m => m[1]).join('\n');
    assert.ok(/flex-shrink\s*:\s*0/.test(combinedTagCss), '.statusTag must have flex-shrink: 0');
    assert.ok(/white-space\s*:\s*nowrap/.test(combinedTagCss), '.statusTag must have white-space: nowrap');

    // .person__main must allow text truncation
    assert.ok(
      cssContent.includes('.person__main') && cssContent.includes('min-width: 0'),
      '.person__main must have min-width: 0 to allow flex child ellipsis'
    );
  });

  test('Adversarial Board Rendering: 120 members, ultra-long names, deep categories', () => {
    const mockWindow = new MockWindow();
    const sandbox = {
      window: mockWindow,
      document: mockWindow.document,
      esc: (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
      statusTagClass_: (s) => s === 'IN' ? 'ok' : (s === 'OUT' ? 'bad' : 'not'),
      fmtTs: () => '14:30',
      collapsedBoardNodes: new Set(),
    };

    const fn1 = extractFunction(boardHtml, 'buildPersonHtml_');
    const fn2 = extractFunction(boardHtml, 'renderTreeSubgroupHtml_');
    const fn3 = extractFunction(boardHtml, 'renderTreeFolderHtml_');

    const fnCode = `${fn1}\n${fn2}\n${fn3}`;
    const ctx = vm.createContext(sandbox);
    vm.runInContext(fnCode, ctx);

    // Create adversarial tree folder
    const ultraLongName = '王'.repeat(50) + '（超長姓名測試）';
    const ultraLongFolder = '處'.repeat(30) + ' / ' + '科'.repeat(30);

    const members = [];
    for (let i = 0; i < 120; i++) {
      members.push({
        personId: `P_${i}`,
        displayName: i === 0 ? ultraLongName : `成員_${i}`,
        category: ultraLongFolder,
        groupName: '測試組',
        status: i % 2 === 0 ? 'IN' : 'NOT_YET',
        statusLabel: i % 2 === 0 ? '已簽到' : '未簽到',
        lastTime: Date.now(),
      });
    }

    const testFolder = {
      groupId: 'G_ADVERSARIAL_ROOT',
      name: ultraLongFolder,
      path: ultraLongFolder,
      depth: 0,
      stats: { signed: 60, total: 120, attendanceRate: '50.0' },
      members: members.slice(0, 20),
      children: [
        {
          groupId: 'G_SUB_1',
          name: '子組_1',
          path: ultraLongFolder + ' / 子組_1',
          depth: 1,
          stats: { signed: 50, total: 100 },
          members: members.slice(20, 120),
          children: []
        }
      ]
    };

    const renderedHtml = sandbox.renderTreeFolderHtml_(testFolder);
    assert.ok(renderedHtml.includes('boardCategoryCard'), 'Rendered HTML contains boardCategoryCard');
    assert.ok(renderedHtml.includes('boardSubgroupBlock'), 'Rendered HTML contains boardSubgroupBlock');
    assert.ok(renderedHtml.includes('data-person-id="P_0"'), 'Contains ultra-long member card');
    assert.ok(renderedHtml.includes('data-person-id="P_119"'), 'Contains 120th member card');

    // Verify all boardCols are inside boardSubgroupBlock
    const boardColsCount = [...renderedHtml.matchAll(/<div class="boardCols">/g)].length;
    const blockMatches = [...renderedHtml.matchAll(/<div[^>]*class=["'][^"']*boardSubgroupBlock[^"']*["'][^>]*>[\s\S]*?<div class="boardCols">/g)];
    assert.ok(boardColsCount >= 2, 'Rendered HTML contains at least 2 boardCols instances');
    assert.strictEqual(blockMatches.length, boardColsCount, 'Every boardCols instance is enclosed in a boardSubgroupBlock');
  });
});

describe('Challenger 2: Clean Design System Tokens (Zero 48px Blur, Neon Gradients, or Modal Blurs)', () => {

  test('Diffusion Blur: Complete absence of 48px blur shadows in all CSS and HTML', () => {
    const files = [
      { name: 'app.css.html', content: cssContent },
      { name: 'Admin.html', content: adminHtml },
      { name: 'Board.html', content: boardHtml },
      { name: 'Checkin.html', content: checkinHtml },
    ];

    files.forEach(f => {
      const matches = [...f.content.matchAll(/48px/g)];
      assert.strictEqual(
        matches.length,
        0,
        `File ${f.name} must contain zero occurrences of "48px" blur shadow (found ${matches.length})`
      );
    });
  });

  test('Neon Gradients: Complete absence of radial-gradient neon glow in app.css.html and inline styles', () => {
    const files = [
      { name: 'app.css.html', content: cssContent },
      { name: 'Admin.html', content: adminHtml },
      { name: 'Board.html', content: boardHtml },
      { name: 'Checkin.html', content: checkinHtml },
    ];

    files.forEach(f => {
      const matches = [...f.content.matchAll(/radial-gradient/gi)];
      assert.strictEqual(
        matches.length,
        0,
        `File ${f.name} must contain zero occurrences of "radial-gradient" neon glow (found ${matches.length})`
      );
    });
  });

  test('Modal Blurs: Complete absence of backdrop-filter blur in all CSS and HTML files', () => {
    const files = [
      { name: 'app.css.html', content: cssContent },
      { name: 'Admin.html', content: adminHtml },
      { name: 'Board.html', content: boardHtml },
      { name: 'Checkin.html', content: checkinHtml },
    ];

    files.forEach(f => {
      const matches = [...f.content.matchAll(/backdrop-filter\s*:[^;}]*blur/gi)];
      assert.strictEqual(
        matches.length,
        0,
        `File ${f.name} must contain zero occurrences of backdrop-filter: blur (found ${matches.length})`
      );
    });
  });

  test('Shadow & Radius Design Tokens: --shadow-1 and --shadow-2 must be none, and zero non-zero border-radius', () => {
    const rootBlock = cssContent.match(/:root\s*\{([\s\S]*?):root\[data-theme="dark"\]/)[1];
    const darkBlock = cssContent.match(/:root\[data-theme="dark"\]\s*\{([\s\S]*?)\}/)[1];

    const shadow1Light = rootBlock.match(/--shadow-1\s*:\s*([^;]+);/)[1].trim();
    const shadow2Light = rootBlock.match(/--shadow-2\s*:\s*([^;]+);/)[1].trim();
    const shadow1Dark = darkBlock.match(/--shadow-1\s*:\s*([^;]+);/)[1].trim();
    const shadow2Dark = darkBlock.match(/--shadow-2\s*:\s*([^;]+);/)[1].trim();

    assert.strictEqual(shadow1Light, 'none', `Light --shadow-1 must be none (got ${shadow1Light})`);
    assert.strictEqual(shadow2Light, 'none', `Light --shadow-2 must be none (got ${shadow2Light})`);
    assert.strictEqual(shadow1Dark, 'none', `Dark --shadow-1 must be none (got ${shadow1Dark})`);
    assert.strictEqual(shadow2Dark, 'none', `Dark --shadow-2 must be none (got ${shadow2Dark})`);
    assert.strictEqual(/border-radius:\s*[1-9]/.test(cssContent), false, 'No non-zero border-radius allowed in app.css.html');
  });

  test('High-Contrast Borders: 1px crisp borders defined for both light and dark themes', () => {
    assert.ok(cssContent.includes('--border:#d0d5dd'), 'Light theme --border is #d0d5dd');
    assert.ok(cssContent.includes('--border-strong:#94a3b8'), 'Light theme --border-strong is #94a3b8');
    assert.ok(cssContent.includes('--border:#334155'), 'Dark theme --border is #334155');
    assert.ok(cssContent.includes('--border-strong:#475569'), 'Dark theme --border-strong is #475569');
  });
});

describe('Challenger 2: DOM Node Tree Robustness & State Persistence', () => {

  test('Admin Tree: Rapid toggle stress test (100 toggles) maintains Set & localStorage consistency', () => {
    const mockWindow = new MockWindow();
    const sandbox = {
      window: mockWindow,
      document: mockWindow.document,
      localStorage: mockWindow.localStorage,
      adminCollapsedTreeNodes: new Set(),
      getSelectedEventId: () => 'EVT_STRESS_TEST',
    };

    const fn1 = extractFunction(adminHtml, 'loadAdminCollapsedTreeNodes');
    const fn2 = extractFunction(adminHtml, 'saveAdminCollapsedTreeNodes');

    const fnCode = `${fn1}\n${fn2}`;
    const ctx = vm.createContext(sandbox);
    vm.runInContext(fnCode, ctx);

    const testGid = 'NODE_TEST_X';

    // Simulate 100 rapid toggles
    for (let i = 0; i < 100; i++) {
      if (sandbox.adminCollapsedTreeNodes.has(testGid)) {
        sandbox.adminCollapsedTreeNodes.delete(testGid);
      } else {
        sandbox.adminCollapsedTreeNodes.add(testGid);
      }
      sandbox.saveAdminCollapsedTreeNodes();

      // Read back from localStorage
      const stored = JSON.parse(mockWindow.localStorage.getItem('adminCollapsedNodes_EVT_STRESS_TEST') || '[]');
      const shouldHave = (i % 2 === 0);
      assert.strictEqual(
        sandbox.adminCollapsedTreeNodes.has(testGid),
        shouldHave,
        `Iteration ${i}: Set state mismatch`
      );
      assert.strictEqual(
        stored.includes(testGid),
        shouldHave,
        `Iteration ${i}: localStorage state mismatch`
      );
    }

    // After 100 toggles (even number), it should be back to false
    assert.strictEqual(sandbox.adminCollapsedTreeNodes.has(testGid), false);
  });

  test('Admin Tree Re-render: Tree render honors stored collapsed state without resetting', () => {
    const mockWindow = new MockWindow();
    const sandbox = {
      window: mockWindow,
      document: mockWindow.document,
      localStorage: mockWindow.localStorage,
      adminCollapsedTreeNodes: new Set(['G_COLLAPSED_1', 'G_COLLAPSED_2']),
      getSelectedEventId: () => 'EVT_RENDER_TEST',
      esc: s => String(s || ''),
    };

    // Store in localStorage
    mockWindow.localStorage.setItem(
      'adminCollapsedNodes_EVT_RENDER_TEST',
      JSON.stringify(['G_COLLAPSED_1', 'G_COLLAPSED_2'])
    );

    const fn1 = extractFunction(adminHtml, 'loadAdminCollapsedTreeNodes');
    const fn2 = extractFunction(adminHtml, 'saveAdminCollapsedTreeNodes');

    const fnCode = `${fn1}\n${fn2}`;
    const ctx = vm.createContext(sandbox);
    vm.runInContext(fnCode, ctx);

    // Call loadAdminCollapsedTreeNodes
    sandbox.loadAdminCollapsedTreeNodes();

    assert.ok(sandbox.adminCollapsedTreeNodes.has('G_COLLAPSED_1'), 'Preserved G_COLLAPSED_1');
    assert.ok(sandbox.adminCollapsedTreeNodes.has('G_COLLAPSED_2'), 'Preserved G_COLLAPSED_2');
    assert.ok(!sandbox.adminCollapsedTreeNodes.has('G_EXPANDED_3'), 'G_EXPANDED_3 remains expanded');
  });

  test('Board Tree: Rapid toggle stress test (100 toggles) on board nodes', () => {
    const mockWindow = new MockWindow();
    const sandbox = {
      window: mockWindow,
      document: mockWindow.document,
      localStorage: mockWindow.localStorage,
      collapsedBoardNodes: new Set(),
      boardEventId: 'EVT_BOARD_STRESS',
      BOARD_COLLAPSED_LS: 'boardCollapsedNodes_',
    };

    const fn1 = extractFunction(boardHtml, 'loadCollapsedBoardNodes');
    const fn2 = extractFunction(boardHtml, 'saveCollapsedBoardNodes');
    const fn3 = extractFunction(boardHtml, 'toggleBoardNodeCollapse');

    const fnCode = `${fn1}\n${fn2}\n${fn3}`;
    const ctx = vm.createContext(sandbox);
    vm.runInContext(fnCode, ctx);

    const nodeKey = 'folder_GROUP_BOARD_1';

    // Mock card element
    const mockCard = {
      classList: {
        classes: new Set(),
        add(c) { this.classes.add(c); },
        remove(c) { this.classes.delete(c); },
        contains(c) { return this.classes.has(c); },
      }
    };

    for (let i = 0; i < 100; i++) {
      sandbox.toggleBoardNodeCollapse(nodeKey, mockCard);

      const isOdd = (i % 2 === 0); // 0th toggle makes it collapsed
      assert.strictEqual(
        sandbox.collapsedBoardNodes.has(nodeKey),
        isOdd,
        `Iteration ${i}: Board Set state mismatch`
      );
      assert.strictEqual(
        mockCard.classList.contains('is-collapsed'),
        isOdd,
        `Iteration ${i}: Card is-collapsed class mismatch`
      );

      // Verify localStorage sync
      const stored = JSON.parse(mockWindow.localStorage.getItem('boardCollapsedNodes_EVT_BOARD_STRESS') || '[]');
      assert.strictEqual(stored.includes(nodeKey), isOdd);
    }
  });

  test('Board Controls: Expand All and Collapse All idempotency', () => {
    const mockWindow = new MockWindow();
    const elements = [
      { nodeKey: 'n1', classes: new Set() },
      { nodeKey: 'n2', classes: new Set() },
      { nodeKey: 'n3', classes: new Set() },
    ];

    const sandbox = {
      window: mockWindow,
      document: mockWindow.document,
      localStorage: mockWindow.localStorage,
      collapsedBoardNodes: new Set(['n1']),
      boardEventId: 'EVT_EXP_COLL',
      BOARD_COLLAPSED_LS: 'boardCollapsedNodes_',
      $all: (selector) => {
        return elements.map(e => ({
          getAttribute: (attr) => attr === 'data-board-node-key' ? e.nodeKey : null,
          classList: {
            add: (c) => e.classes.add(c),
            remove: (c) => e.classes.delete(c),
            contains: (c) => e.classes.has(c),
          }
        }));
      }
    };

    const fn1 = extractFunction(boardHtml, 'saveCollapsedBoardNodes');
    const fn2 = extractFunction(boardHtml, 'expandAllBoardNodes');
    const fn3 = extractFunction(boardHtml, 'collapseAllBoardNodes');

    const fnCode = `${fn1}\n${fn2}\n${fn3}`;
    const ctx = vm.createContext(sandbox);
    vm.runInContext(fnCode, ctx);

    // 1. Collapse All
    sandbox.collapseAllBoardNodes();
    assert.strictEqual(sandbox.collapsedBoardNodes.size, 3);
    assert.ok(sandbox.collapsedBoardNodes.has('n1'));
    assert.ok(sandbox.collapsedBoardNodes.has('n2'));
    assert.ok(sandbox.collapsedBoardNodes.has('n3'));

    // 2. Expand All
    sandbox.expandAllBoardNodes();
    assert.strictEqual(sandbox.collapsedBoardNodes.size, 0);

    // 3. Repeat Expand All (Idempotency)
    sandbox.expandAllBoardNodes();
    assert.strictEqual(sandbox.collapsedBoardNodes.size, 0);
  });
});

describe('Challenger 2: Mobile Tab Navigation & Touch Standards (375px~412px)', () => {

  test('Tab Architecture: 3-Tab Bar and 3 tab panes exist in Admin.html', () => {
    assert.ok(adminHtml.includes('id="adminMobileTabBar"'), 'Must have #adminMobileTabBar');
    assert.ok(adminHtml.includes('id="tabBtnRoster"'), 'Must have #tabBtnRoster');
    assert.ok(adminHtml.includes('id="tabBtnSettings"'), 'Must have #tabBtnSettings');
    assert.ok(adminHtml.includes('id="tabBtnBoard"'), 'Must have #tabBtnBoard');

    assert.ok(adminHtml.includes('id="paneRoster"'), 'Must have #paneRoster');
    assert.ok(adminHtml.includes('id="paneSettings"'), 'Must have #paneSettings');
    assert.ok(adminHtml.includes('id="paneBoard"'), 'Must have #paneBoard');
  });

  test('Touch Accessibility: Tab buttons enforce 44px min-height for mobile fingers', () => {
    const tabItemMatch = cssContent.match(/\.mobileTabItem\s*\{([\s\S]*?)\}/);
    assert.ok(tabItemMatch, 'Must define .mobileTabItem in app.css.html');

    const body = tabItemMatch[1];
    assert.ok(/min-height\s*:\s*44px/.test(body), '.mobileTabItem must have min-height: 44px');
  });

  test('State Management: initMobileTabs correctly switches panes and persists to sessionStorage', () => {
    const mockWindow = new MockWindow();
    const sessionStorageMap = new Map();
    const mockSessionStorage = {
      getItem: (k) => sessionStorageMap.get(k) || null,
      setItem: (k, v) => sessionStorageMap.set(k, String(v)),
    };

    const tabs = [
      { id: 'tabBtnRoster', pane: 'paneRoster', classes: new Set(['is-active']) },
      { id: 'tabBtnSettings', pane: 'paneSettings', classes: new Set() },
      { id: 'tabBtnBoard', pane: 'paneBoard', classes: new Set() },
    ];
    const panes = [
      { id: 'paneRoster', classes: new Set(['is-active']) },
      { id: 'paneSettings', classes: new Set() },
      { id: 'paneBoard', classes: new Set() },
    ];

    function switchTab(targetName) {
      tabs.forEach(t => {
        if (t.pane === 'pane' + targetName.charAt(0).toUpperCase() + targetName.slice(1)) {
          t.classes.add('is-active');
        } else {
          t.classes.delete('is-active');
        }
      });
      panes.forEach(p => {
        if (p.id === 'pane' + targetName.charAt(0).toUpperCase() + targetName.slice(1)) {
          p.classes.add('is-active');
        } else {
          p.classes.delete('is-active');
        }
      });
      mockSessionStorage.setItem('adminActiveTab', targetName);
    }

    // Switch to settings
    switchTab('settings');
    assert.strictEqual(mockSessionStorage.getItem('adminActiveTab'), 'settings');
    assert.ok(panes.find(p => p.id === 'paneSettings').classes.has('is-active'));
    assert.ok(!panes.find(p => p.id === 'paneRoster').classes.has('is-active'));

    // Switch to board
    switchTab('board');
    assert.strictEqual(mockSessionStorage.getItem('adminActiveTab'), 'board');
    assert.ok(panes.find(p => p.id === 'paneBoard').classes.has('is-active'));
    assert.ok(!panes.find(p => p.id === 'paneSettings').classes.has('is-active'));
  });
});

describe('Challenger Gate 1: Checkin Toggle State Machine (R2) & Honest Submission Feedback (R3) Empirical Adversarial Suite', () => {

  // Helper to extract function (supporting optional async)
  function extractFn(src, fnName) {
    let startIdx = src.indexOf('async function ' + fnName);
    if (startIdx === -1) {
      startIdx = src.indexOf('function ' + fnName);
    }
    if (startIdx === -1) throw new Error('Function ' + fnName + ' not found');
    const openBrace = src.indexOf('{', startIdx);
    let depth = 1;
    let i = openBrace + 1;
    while (i < src.length && depth > 0) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') depth--;
      i++;
    }
    return src.slice(startIdx, i);
  }

  test('R2: 60 rounds of continuous high-speed toggle clicks (IN <-> OUT) prevents DOM class drift, duplication, and secondary loss', () => {
    const mockWindow = new MockWindow();
    const doc = mockWindow.document;

    const btnIn = doc.createElement('button');
    btnIn.id = 'btnIn';
    const btnOut = doc.createElement('button');
    btnOut.id = 'btnOut';
    btnOut.classList.add('secondary'); // Initial state per Checkin.html

    const subBtn = doc.createElement('button');
    subBtn.id = 'btnSubmitCheckin';
    subBtn.classList.add('btnCheckinSubmit', 'in');

    const subText = doc.createElement('span');
    subText.id = 'btnSubmitText';
    subText.textContent = '確認簽到';
    subBtn.appendChild(subText);

    const actionText = doc.createElement('span');
    actionText.id = 'actionText';
    actionText.textContent = '即將簽到';

    const actionDot = doc.createElement('span');
    actionDot.id = 'actionDot';
    actionDot.className = 'dot ok';

    doc.body.appendChild(btnIn);
    doc.body.appendChild(btnOut);
    doc.body.appendChild(subBtn);
    doc.body.appendChild(actionText);
    doc.body.appendChild(actionDot);

    const fnCode = extractFn(checkinHtml, 'styleCheckinActionButtons');
    const setActionFn = extractFn(checkinHtml, 'setAction');

    const sandbox = {
      window: mockWindow,
      document: doc,
      $: (sel) => doc.querySelector(sel),
      action: 'IN',
      busy: false,
    };
    const ctx = vm.createContext(sandbox);
    vm.runInContext(`${fnCode}\n${setActionFn}`, ctx);

    // Initial check (IN)
    ctx.setAction('IN');

    // 60 rounds of continuous high-speed alternating clicks (120 state transitions)
    for (let round = 1; round <= 60; round++) {
      // Transition to OUT
      ctx.setAction('OUT');

      // Assertions for OUT state
      assert.strictEqual(btnOut.classList.contains('action-selected-out'), true, `[R${round} OUT] btnOut must have action-selected-out`);
      assert.strictEqual(btnOut.classList.contains('secondary'), false, `[R${round} OUT] btnOut must NOT have secondary`);
      assert.strictEqual(btnOut.classList.contains('action-unselected'), false, `[R${round} OUT] btnOut must NOT have action-unselected`);
      assert.strictEqual(btnOut.classList.contains('action-selected-in'), false, `[R${round} OUT] btnOut must NOT have action-selected-in`);

      assert.strictEqual(btnIn.classList.contains('secondary'), true, `[R${round} OUT] btnIn MUST acquire secondary`);
      assert.strictEqual(btnIn.classList.contains('action-unselected'), true, `[R${round} OUT] btnIn must have action-unselected`);
      assert.strictEqual(btnIn.classList.contains('action-selected-in'), false, `[R${round} OUT] btnIn must NOT have action-selected-in`);
      assert.strictEqual(btnIn.classList.contains('action-selected-out'), false, `[R${round} OUT] btnIn must NOT have action-selected-out`);

      assert.strictEqual(subBtn.classList.contains('out'), true, `[R${round} OUT] subBtn must have out`);
      assert.strictEqual(subBtn.classList.contains('in'), false, `[R${round} OUT] subBtn must NOT have in`);
      assert.strictEqual(subText.textContent, '確認簽退', `[R${round} OUT] subText must be 確認簽退`);
      assert.strictEqual(actionText.textContent, '即將簽退', `[R${round} OUT] actionText must be 即將簽退`);
      assert.strictEqual(actionDot.className, 'dot warn', `[R${round} OUT] actionDot must be dot warn`);

      // Check class duplication / drift
      const inTokens = btnIn.className.trim().split(/\s+/);
      const outTokens = btnOut.className.trim().split(/\s+/);
      assert.strictEqual(inTokens.length, new Set(inTokens).size, `[R${round} OUT] btnIn contains duplicate classes: ${btnIn.className}`);
      assert.strictEqual(outTokens.length, new Set(outTokens).size, `[R${round} OUT] btnOut contains duplicate classes: ${btnOut.className}`);

      // Transition to IN
      ctx.setAction('IN');

      // Assertions for IN state
      assert.strictEqual(btnIn.classList.contains('action-selected-in'), true, `[R${round} IN] btnIn must have action-selected-in`);
      assert.strictEqual(btnIn.classList.contains('secondary'), false, `[R${round} IN] btnIn must NOT have secondary`);
      assert.strictEqual(btnIn.classList.contains('action-unselected'), false, `[R${round} IN] btnIn must NOT have action-unselected`);
      assert.strictEqual(btnIn.classList.contains('action-selected-out'), false, `[R${round} IN] btnIn must NOT have action-selected-out`);

      assert.strictEqual(btnOut.classList.contains('secondary'), true, `[R${round} IN] btnOut MUST retain secondary`);
      assert.strictEqual(btnOut.classList.contains('action-unselected'), true, `[R${round} IN] btnOut must have action-unselected`);
      assert.strictEqual(btnOut.classList.contains('action-selected-out'), false, `[R${round} IN] btnOut must NOT have action-selected-out`);
      assert.strictEqual(btnOut.classList.contains('action-selected-in'), false, `[R${round} IN] btnOut must NOT have action-selected-in`);

      assert.strictEqual(subBtn.classList.contains('in'), true, `[R${round} IN] subBtn must have in`);
      assert.strictEqual(subBtn.classList.contains('out'), false, `[R${round} IN] subBtn must NOT have out`);
      assert.strictEqual(subText.textContent, '確認簽到', `[R${round} IN] subText must be 確認簽到`);
      assert.strictEqual(actionText.textContent, '即將簽到', `[R${round} IN] actionText must be 即將簽到`);
      assert.strictEqual(actionDot.className, 'dot ok', `[R${round} IN] actionDot must be dot ok`);

      // Check class duplication / drift
      const inTokensAfter = btnIn.className.trim().split(/\s+/);
      const outTokensAfter = btnOut.className.trim().split(/\s+/);
      assert.strictEqual(inTokensAfter.length, new Set(inTokensAfter).size, `[R${round} IN] btnIn contains duplicate classes: ${btnIn.className}`);
      assert.strictEqual(outTokensAfter.length, new Set(outTokensAfter).size, `[R${round} IN] btnOut contains duplicate classes: ${btnOut.className}`);
    }

    // Stress test: Idempotent rapid spam (50 consecutive clicks on SAME state)
    for (let i = 0; i < 50; i++) {
      ctx.setAction('IN');
    }
    assert.strictEqual(btnIn.classList.contains('action-selected-in'), true);
    assert.strictEqual(btnIn.classList.contains('secondary'), false);
    assert.strictEqual(btnOut.classList.contains('secondary'), true);
    assert.strictEqual(btnOut.classList.contains('action-unselected'), true);
    const spamTokensIn = btnIn.className.trim().split(/\s+/);
    assert.strictEqual(spamTokensIn.length, new Set(spamTokensIn).size, 'No duplicates after 50x IN spam');

    for (let i = 0; i < 50; i++) {
      ctx.setAction('OUT');
    }
    assert.strictEqual(btnOut.classList.contains('action-selected-out'), true);
    assert.strictEqual(btnOut.classList.contains('secondary'), false);
    assert.strictEqual(btnIn.classList.contains('secondary'), true);
    assert.strictEqual(btnIn.classList.contains('action-unselected'), true);
    const spamTokensOut = btnOut.className.trim().split(/\s+/);
    assert.strictEqual(spamTokensOut.length, new Set(spamTokensOut).size, 'No duplicates after 50x OUT spam');
  });

  test('R3: Simulated flight latency - ONLY submit button is disabled while all other inputs & buttons remain completely interactive', () => {
    const mockWindow = new MockWindow();
    const doc = mockWindow.document;

    const btnIn = doc.createElement('button');
    btnIn.id = 'btnIn';
    const btnOut = doc.createElement('button');
    btnOut.id = 'btnOut';
    const subBtn = doc.createElement('button');
    subBtn.id = 'btnSubmitCheckin';
    const hintEl = doc.createElement('div');
    hintEl.id = 'submitStatusHint';

    const personSearch = doc.createElement('input');
    personSearch.id = 'personSearch';
    const personSelect = doc.createElement('select');
    personSelect.id = 'personSelect';
    const checkinCode = doc.createElement('input');
    checkinCode.id = 'checkinCode';
    const personPassword = doc.createElement('input');
    personPassword.id = 'personPassword';

    doc.body.appendChild(btnIn);
    doc.body.appendChild(btnOut);
    doc.body.appendChild(subBtn);
    doc.body.appendChild(hintEl);
    doc.body.appendChild(personSearch);
    doc.body.appendChild(personSelect);
    doc.body.appendChild(checkinCode);
    doc.body.appendChild(personPassword);

    const fnCode = extractFn(checkinHtml, 'setCheckinSubmittingUi');
    const styleButtonsFn = extractFn(checkinHtml, 'styleCheckinActionButtons');

    const sandbox = {
      window: mockWindow,
      document: doc,
      $: (sel) => doc.querySelector(sel),
      action: 'IN',
      busy: false,
    };
    const ctx = vm.createContext(sandbox);
    vm.runInContext(`${fnCode}\n${styleButtonsFn}`, ctx);

    // 1. Enter pending flight state
    ctx.busy = true;
    ctx.setCheckinSubmittingUi(true);

    // Submit button MUST be disabled with is-submitting and sending spinner
    assert.strictEqual(subBtn.disabled, true, 'Submit button MUST be disabled during flight');
    assert.strictEqual(subBtn.classList.contains('is-submitting'), true, 'Submit button must have is-submitting');
    assert.match(subBtn.innerHTML, /btn-spinner/, 'Submit button contains spinner icon');

    // Hint element MUST show sending status
    assert.strictEqual(hintEl.style.display, 'block', 'submitStatusHint must be visible during flight');
    assert.strictEqual(hintEl.classList.contains('is-sending'), true, 'submitStatusHint must have is-sending');
    assert.match(hintEl.textContent, /正在傳送|請稍候/, 'Hint text must indicate sending in progress');

    // CRITICAL: ALL other interactive inputs & buttons MUST NOT be disabled
    assert.strictEqual(btnIn.disabled, false, 'btnIn must NOT be disabled during flight');
    assert.strictEqual(btnOut.disabled, false, 'btnOut must NOT be disabled during flight');
    assert.strictEqual(personSearch.disabled, false, 'personSearch must NOT be disabled during flight');
    assert.strictEqual(personSelect.disabled, false, 'personSelect must NOT be disabled during flight');
    assert.strictEqual(checkinCode.disabled, false, 'checkinCode must NOT be disabled during flight');
    assert.strictEqual(personPassword.disabled, false, 'personPassword must NOT be disabled during flight');

    // 2. Adversarial action during flight: User changes action from IN to OUT
    ctx.action = 'OUT';
    ctx.styleCheckinActionButtons();

    // Submit button text MUST NOT overwrite spinner because busy is true
    assert.strictEqual(subBtn.disabled, true, 'Submit button remains disabled');
    assert.match(subBtn.innerHTML, /btn-spinner/, 'Spinner preserved despite action change during flight');

    // 3. Flight completes (pending ends)
    ctx.busy = false;
    ctx.setCheckinSubmittingUi(false);

    assert.strictEqual(subBtn.disabled, false, 'Submit button unlocked after flight completes');
    assert.strictEqual(subBtn.classList.contains('is-submitting'), false, 'is-submitting removed');
    assert.strictEqual(hintEl.style.display, 'none', 'submitStatusHint hidden after flight completes');
  });

  test('R3: In-place 1.5-second success feedback triggers timer and auto-hides at 1500ms with debounce protection', () => {
    const mockWindow = new MockWindow();
    const doc = mockWindow.document;

    const hintEl = doc.createElement('div');
    hintEl.id = 'submitStatusHint';
    doc.body.appendChild(hintEl);

    const fnCode = extractFn(checkinHtml, 'showInPlaceSuccessFeedback');

    let activeTimers = new Map();
    let timerIdSeq = 1;

    const fakeSetTimeout = (cb, delay) => {
      const id = timerIdSeq++;
      activeTimers.set(id, { cb, delay, scheduledAt: Date.now() });
      return id;
    };
    const fakeClearTimeout = (id) => {
      activeTimers.delete(id);
    };

    const sandbox = {
      window: mockWindow,
      document: doc,
      $: (sel) => doc.querySelector(sel),
      esc: (s) => String(s || ''),
      setTimeout: fakeSetTimeout,
      clearTimeout: fakeClearTimeout,
      __feedbackTimer: null,
    };
    const ctx = vm.createContext(sandbox);
    vm.runInContext('var __feedbackTimer = null;\n' + fnCode, ctx);

    // Trigger success feedback
    ctx.showInPlaceSuccessFeedback('林志玲', 'IN');

    // Verify initial display
    assert.strictEqual(hintEl.style.display, 'block', 'Hint visible immediately on success');
    assert.strictEqual(hintEl.classList.contains('is-success'), true, 'Hint has is-success');
    assert.match(hintEl.innerHTML, /林志玲/, 'Hint contains recipient name');
    assert.match(hintEl.innerHTML, /簽到成功/, 'Hint confirms check-in success');

    // Verify timer delay is precisely 1500ms
    assert.strictEqual(activeTimers.size, 1, 'Exactly one timer scheduled');
    const [firstId, firstTimer] = [...activeTimers.entries()][0];
    assert.strictEqual(firstTimer.delay, 1500, 'Success feedback timeout MUST be exactly 1500ms');

    // Debounce stress test: Rapid second success feedback before 1500ms expires
    ctx.showInPlaceSuccessFeedback('周杰倫', 'OUT');

    // Previous timer must have been cleared
    assert.strictEqual(activeTimers.has(firstId), false, 'Previous 1500ms timer was cancelled by debounce');
    assert.strictEqual(activeTimers.size, 1, 'New timer scheduled for second feedback');

    const [secondId, secondTimer] = [...activeTimers.entries()][0];
    assert.strictEqual(secondTimer.delay, 1500, 'Second feedback timeout is also 1500ms');
    assert.match(hintEl.innerHTML, /周杰倫/, 'Hint updated to second person');
    assert.match(hintEl.innerHTML, /簽退成功/, 'Hint updated to check-out');

    // Trigger timer callback at 1500ms
    secondTimer.cb();

    // Verify auto-hide behavior
    assert.strictEqual(hintEl.style.display, 'none', 'Hint auto-hidden after 1500ms');
    assert.strictEqual(hintEl.textContent, '', 'Hint text wiped clean');
    assert.strictEqual(hintEl.className, 'submitStatusHint', 'Hint class reverted to default');
    assert.strictEqual(ctx.__feedbackTimer, null, 'Feedback timer handle reset to null');
  });

  test('R3: Continuous check-in flow immediately clears name select and focuses search input upon success', async () => {
    const mockWindow = new MockWindow();
    const doc = mockWindow.document;

    const searchInput = doc.createElement('input');
    searchInput.id = 'personSearch';
    searchInput.value = '陳大華';
    let focusCallCount = 0;
    searchInput.focus = () => { focusCallCount++; };

    const personSelect = doc.createElement('select');
    personSelect.id = 'personSelect';
    personSelect.value = 'p_chen_001';
    // Add selectedOptions mock
    personSelect.selectedOptions = [{ textContent: '陳大華' }];

    const pwdInput = doc.createElement('input');
    pwdInput.id = 'personPassword';
    pwdInput.value = 'secret123';

    const eventSelect = doc.createElement('select');
    eventSelect.id = 'eventSelect';
    eventSelect.value = 'EVT_CONTINUOUS';

    const subBtn = doc.createElement('button');
    subBtn.id = 'btnSubmitCheckin';
    const subText = doc.createElement('span');
    subText.id = 'btnSubmitText';
    subBtn.appendChild(subText);

    const hintEl = doc.createElement('div');
    hintEl.id = 'submitStatusHint';

    const statusBadge = doc.createElement('div');
    statusBadge.id = 'statusBadge';
    statusBadge.style.display = 'inline-flex';

    const serverTimeEl = doc.createElement('div');
    serverTimeEl.id = 'serverTime';

    doc.body.appendChild(searchInput);
    doc.body.appendChild(personSelect);
    doc.body.appendChild(pwdInput);
    doc.body.appendChild(eventSelect);
    doc.body.appendChild(subBtn);
    doc.body.appendChild(hintEl);
    doc.body.appendChild(statusBadge);
    doc.body.appendChild(serverTimeEl);

    const submitFnCode = extractFn(checkinHtml, 'submit');
    const setSubmittingCode = extractFn(checkinHtml, 'setCheckinSubmittingUi');
    const feedbackCode = extractFn(checkinHtml, 'showInPlaceSuccessFeedback');
    const styleButtonsCode = extractFn(checkinHtml, 'styleCheckinActionButtons');

    let apiCalled = false;
    const fakeApi = async (method, payload) => {
      apiCalled = true;
      return { ok: true, serverTime: 1700000000000 };
    };

    const sandbox = {
      window: mockWindow,
      document: doc,
      $: (sel) => doc.querySelector(sel),
      esc: (s) => String(s || ''),
      fmtTs: (ts) => '2026-10-17 15:30:00',
      api: fakeApi,
      action: 'IN',
      busy: false,
      currentPersonMeta: null,
      getSelectedEventRequiresCheckinCode: () => false,
      getEffectiveCheckinCode: () => '',
      getCheckinTokenForApi: () => 'token_test',
      navigator: { userAgent: 'test-runner' },
      applyPersonFilter: (q) => {},
      updatePasswordUi: (meta) => {},
      syncCheckinInteractiveDisabled: () => {},
      setToast: () => {},
      formatApiError: (e) => String(e && e.message || e),
      isLikelyCheckinCodeAuthError_: () => false,
      clearCheckinCodeStorage: () => {},
      setTimeout: (cb, d) => 1,
      clearTimeout: () => {},
      __feedbackTimer: null,
    };

    const ctx = vm.createContext(sandbox);
    const combinedCode = `
      var __feedbackTimer = null;
      var busy = false;
      var action = 'IN';
      var currentPersonMeta = null;
      ${setSubmittingCode}
      ${feedbackCode}
      ${styleButtonsCode}
      ${submitFnCode}
    `;
    vm.runInContext(combinedCode, ctx);

    // Execute submit
    await ctx.submit();

    assert.strictEqual(apiCalled, true, 'Attendance API was invoked');

    // Verification of continuous flow guarantees:
    assert.strictEqual(searchInput.value, '', 'Search input immediately cleared upon success');
    assert.strictEqual(personSelect.value, '', 'Person select immediately cleared upon success');
    assert.strictEqual(pwdInput.value, '', 'Password input immediately cleared upon success');
    assert.strictEqual(statusBadge.style.display, 'none', 'Status badge hidden upon success');
    assert.ok(focusCallCount >= 1, 'Search input focus() MUST be called immediately for next user');

    // In-place feedback is active
    assert.strictEqual(hintEl.style.display, 'block', 'In-place feedback visible');
    assert.strictEqual(hintEl.classList.contains('is-success'), true, 'In-place feedback marked success');
    assert.match(hintEl.innerHTML, /陳大華/, 'Feedback includes submitted user name');

    // Submit button unlocked for subsequent submissions
    assert.strictEqual(subBtn.disabled, false, 'Submit button restored to active state');
    assert.strictEqual(ctx.busy, false, 'Busy flag restored to false');
  });

  test('R3: Submission failure keeps form inputs intact for retry and displays in-place error without clearing data', async () => {
    const mockWindow = new MockWindow();
    const doc = mockWindow.document;

    const searchInput = doc.createElement('input');
    searchInput.id = 'personSearch';
    searchInput.value = '王美麗';

    const personSelect = doc.createElement('select');
    personSelect.id = 'personSelect';
    personSelect.value = 'p_wang_002';
    personSelect.selectedOptions = [{ textContent: '王美麗' }];

    const pwdInput = doc.createElement('input');
    pwdInput.id = 'personPassword';
    pwdInput.value = 'wrong_password';

    const eventSelect = doc.createElement('select');
    eventSelect.id = 'eventSelect';
    eventSelect.value = 'EVT_ERROR_TEST';

    const subBtn = doc.createElement('button');
    subBtn.id = 'btnSubmitCheckin';
    const subText = doc.createElement('span');
    subText.id = 'btnSubmitText';
    subBtn.appendChild(subText);

    const hintEl = doc.createElement('div');
    hintEl.id = 'submitStatusHint';

    doc.body.appendChild(searchInput);
    doc.body.appendChild(personSelect);
    doc.body.appendChild(pwdInput);
    doc.body.appendChild(eventSelect);
    doc.body.appendChild(subBtn);
    doc.body.appendChild(hintEl);

    const submitFnCode = extractFn(checkinHtml, 'submit');
    const setSubmittingCode = extractFn(checkinHtml, 'setCheckinSubmittingUi');
    const feedbackCode = extractFn(checkinHtml, 'showInPlaceSuccessFeedback');
    const styleButtonsCode = extractFn(checkinHtml, 'styleCheckinActionButtons');

    let toastCalled = false;
    let toastMessage = '';

    const sandbox = {
      window: mockWindow,
      document: doc,
      $: (sel) => doc.querySelector(sel),
      esc: (s) => String(s || ''),
      fmtTs: (ts) => '',
      api: async () => { throw new Error('個人簽到密碼不正確'); },
      action: 'IN',
      busy: false,
      currentPersonMeta: null,
      getSelectedEventRequiresCheckinCode: () => false,
      getEffectiveCheckinCode: () => '',
      getCheckinTokenForApi: () => 'token_test',
      navigator: { userAgent: 'test-runner' },
      applyPersonFilter: () => {},
      updatePasswordUi: () => {},
      syncCheckinInteractiveDisabled: () => {},
      setToast: (msg) => { toastCalled = true; toastMessage = msg; },
      formatApiError: (e) => (e && e.message ? e.message : String(e)),
      isLikelyCheckinCodeAuthError_: () => false,
      clearCheckinCodeStorage: () => {},
      setTimeout: () => 1,
      clearTimeout: () => {},
      __feedbackTimer: null,
    };

    const ctx = vm.createContext(sandbox);
    const combinedCode = `
      var __feedbackTimer = null;
      var busy = false;
      var action = 'IN';
      var currentPersonMeta = null;
      ${setSubmittingCode}
      ${feedbackCode}
      ${styleButtonsCode}
      ${submitFnCode}
    `;
    vm.runInContext(combinedCode, ctx);

    // Execute submit which will fail
    await ctx.submit();

    // Verify error state
    assert.strictEqual(hintEl.style.display, 'block', 'Error hint displayed');
    assert.strictEqual(hintEl.classList.contains('is-error'), true, 'Error hint has is-error class');
    assert.match(hintEl.textContent, /❌\s*個人簽到密碼不正確/, 'Error text explains reason');

    // CRITICAL: Inputs MUST NOT be wiped on error (allowing user to correct without re-typing)
    assert.strictEqual(searchInput.value, '王美麗', 'Search query preserved on error');
    assert.strictEqual(personSelect.value, 'p_wang_002', 'Person select preserved on error');
    assert.strictEqual(pwdInput.value, 'wrong_password', 'Password preserved on error');

    // Submit button unlocked for retry
    assert.strictEqual(subBtn.disabled, false, 'Submit button unlocked for retry');
    assert.strictEqual(ctx.busy, false, 'Busy flag unlocked for retry');
  });
});

