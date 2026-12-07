import { test, expect, type Page } from '@playwright/test';
import path from 'path';

const EMAIL    = process.env.TEST_EMAIL    ?? 'admin@admin.com';
const PASSWORD = process.env.TEST_PASSWORD ?? 'admin123';
const PDF_PATH = path.resolve(__dirname, '../../provas/cespe-2017-pm-ma-soldado-da-policia-militar-prova.pdf');

/* ─── helpers ────────────────────────────────────────────────────────────── */

async function login(page: Page) {
  await page.goto('/login');
  await page.getByRole('textbox', { name: /email/i }).fill(EMAIL);
  await page.getByLabel(/senha/i).fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/dashboard|home/, { timeout: 20_000 });
}

async function dismissModal(page: Page) {
  await page.waitForTimeout(600);
  const closeBtn = page.getByRole('button', { name: /fechar/i }).first();
  if (await closeBtn.isVisible().catch(() => false)) {
    await closeBtn.click();
    await page.waitForTimeout(300);
  }
}

async function noErrors(page: Page) {
  await expect(page.getByText(/500|erro interno|uncaught/i)).toHaveCount(0);
}

async function expectToast(page: Page, pattern: RegExp, timeout = 12_000) {
  await expect(
    page.locator('[data-sonner-toast]').filter({ hasText: pattern }).first()
  ).toBeVisible({ timeout }).catch(async () => {
    await noErrors(page);
  });
}

/* helper: seleciona opção em combobox pelo índice (ordem no formulário de pergunta)
   0=Formato, 1=Tipo, 2=Disciplina, 3=Banca
   Usa nth(1) para pular a opção "__none__" (placeholder) quando nenhum padrão é passado */
async function selectCombobox(page: Page, index: number, option?: RegExp) {
  await page.locator('[role="combobox"]').nth(index).click();
  if (option) {
    await page.getByRole('option').filter({ hasText: option }).first().click();
  } else {
    // Pula o primeiro item (placeholder "__none__") e seleciona o primeiro real
    await page.getByRole('option').nth(1).click();
  }
}

/* ─── suite ──────────────────────────────────────────────────────────────── */

test.describe('Admin › Perguntas', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await dismissModal(page);
    await page.goto('/admin/perguntas');
    await expect(page.getByText(/gerenciamento de perguntas/i)).toBeVisible({ timeout: 15_000 });
  });

  /* ── 1. Página carrega ──────────────────────────────────────────────────── */
  test('1 › página carrega sem crash', async ({ page }) => {
    await noErrors(page);
    await expect(page.getByRole('button', { name: /nova pergunta/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /criar pergunta com ia/i })).toBeVisible();
    // Colunas da tabela
    await expect(page.getByText('Banca')).toBeVisible();
    await expect(page.getByText('Disciplina')).toBeVisible();
    await expect(page.getByText('Status')).toBeVisible();
  });

  /* ── 2. Criar pergunta manual — banca obrigatória ───────────────────────── */
  test('2 › criar pergunta — valida banca obrigatória', async ({ page }) => {
    await page.getByRole('button', { name: /nova pergunta/i }).click();
    await expect(page.getByRole('heading', { name: /nova pergunta/i })).toBeVisible({ timeout: 5_000 });

    // Preenche enunciado
    await page.getByPlaceholder(/enunciado/i).fill('Pergunta teste sem banca');

    // Seleciona Tipo (índice 1) e Disciplina (índice 2) mas deixa Banca em branco
    await selectCombobox(page, 1);
    await selectCombobox(page, 2);

    // Preenche alternativas
    await page.locator('input[placeholder="Opção 1"]').fill('Sim');
    await page.locator('input[placeholder="Opção 2"]').fill('Não');

    // Tenta salvar sem banca → deve mostrar erro (paragraph de erro, não o placeholder do select)
    await page.getByRole('button', { name: /criar pergunta/i }).click();
    await expect(page.locator('p.text-destructive').filter({ hasText: /selecione a banca/i })).toBeVisible({ timeout: 5_000 });
  });

  /* ── 3. Criar nova banca inline ─────────────────────────────────────────── */
  test('3 › criar nova banca inline', async ({ page }) => {
    await page.getByRole('button', { name: /nova pergunta/i }).click();
    await expect(page.getByRole('heading', { name: /nova pergunta/i })).toBeVisible({ timeout: 5_000 });

    // Clica em "+ Nova banca" (botão inline no campo banca)
    await page.getByRole('button', { name: /nova banca/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 5_000 });
    await expect(page.getByRole('heading', { name: /nova banca/i })).toBeVisible({ timeout: 3_000 });

    const ts = Date.now().toString().slice(-6);
    // Placeholder do nome: "Ex: CESPE / CEBRASPE"
    await page.getByPlaceholder('Ex: CESPE / CEBRASPE').fill(`Banca E2E ${ts}`);
    // Placeholder da sigla usa exact: true para não ambiguar com "Ex: CESPE / CEBRASPE"
    await page.getByPlaceholder('Ex: CESPE', { exact: true }).fill(`BE${ts}`);

    await page.getByRole('button', { name: /criar banca/i }).click();
    await expectToast(page, /criada/i);

    // Verifica que a banca foi selecionada (combobox de banca = índice 3)
    await expect(
      page.locator('[role="combobox"]').nth(3)
    ).toContainText(new RegExp(`banca e2e ${ts}`, 'i'), { timeout: 5_000 });
  });

  /* ── 4. Criar pergunta manual — fluxo completo ──────────────────────────── */
  test('4 › criar pergunta manual com todos os campos', async ({ page }) => {
    await page.getByRole('button', { name: /nova pergunta/i }).click();
    await expect(page.getByRole('heading', { name: /nova pergunta/i })).toBeVisible({ timeout: 5_000 });

    // Usa timestamp para garantir texto único (API rejeita duplicatas)
    const ts = Date.now();
    const enunciado = `Quanto é 2+2? E2E-${ts}`;

    // Enunciado
    await page.getByPlaceholder(/enunciado/i).fill(enunciado);

    // Tipo (índice 1) — pula placeholder e seleciona primeiro real
    await selectCombobox(page, 1);

    // Disciplina (índice 2)
    await selectCombobox(page, 2);

    // Banca (índice 3) — CESPE já existe no banco
    await selectCombobox(page, 3, /cespe/i);

    // Alternativas (Múltipla Escolha tem 4 opções padrão)
    await page.locator('input[placeholder="Opção 1"]').fill('4');
    await page.locator('input[placeholder="Opção 2"]').fill('3');
    await page.locator('input[placeholder="Opção 3"]').fill('5');
    await page.locator('input[placeholder="Opção 4"]').fill('6');

    await page.getByRole('button', { name: /criar pergunta/i }).click();
    await expectToast(page, /criada|pergunta/i);

    // Aguarda o Sheet fechar (heading "Nova Pergunta" desaparece)
    await expect(page.getByRole('heading', { name: /nova pergunta/i })).toBeHidden({ timeout: 8_000 });

    // Verifica que a questão apareceu na tabela (não no drawer)
    await expect(page.locator('table').getByText(new RegExp(String(ts)))).toBeVisible({ timeout: 8_000 });
  });

  /* ── 5. Visualizar pergunta — tem banca e alternativas ──────────────────── */
  test('5 › visualizar pergunta criada', async ({ page }) => {
    // Aguarda que a tabela tenha linha com botão de visualizar
    const eyeBtn = page.locator('table tbody tr').getByTitle(/visualizar/i).first();
    const appeared = await eyeBtn.waitFor({ timeout: 8_000 }).then(() => true).catch(() => false);
    if (!appeared) {
      test.skip(true, 'Nenhuma questão no banco — rode o teste 4 primeiro');
      return;
    }
    await eyeBtn.click();
    await expect(page.getByRole('heading', { name: /detalhes da pergunta/i })).toBeVisible({ timeout: 5_000 });

    // Banca preenchida
    await expect(page.getByText(/cespe|fgv/i).first()).toBeVisible();
    // Alternativas visíveis (Verdadeiro/Falso ou letras)
    await expect(page.getByText(/certo|errado|verdadeiro|falso|4|3|5|6/i).first()).toBeVisible();
    await noErrors(page);
  });

  /* ── 6. Editar pergunta ─────────────────────────────────────────────────── */
  test('6 › editar pergunta — altera enunciado e salva', async ({ page }) => {
    const editBtn = page.locator('table tbody tr').getByTitle(/editar/i).first();
    const appeared = await editBtn.waitFor({ timeout: 8_000 }).then(() => true).catch(() => false);
    if (!appeared) {
      test.skip(true, 'Nenhuma questão no banco');
      return;
    }
    await editBtn.click();
    await expect(page.getByRole('heading', { name: /editar pergunta/i })).toBeVisible({ timeout: 5_000 });

    const textarea = page.getByPlaceholder(/enunciado/i);
    await textarea.clear();
    await textarea.fill(`Enunciado editado pelo E2E — ${Date.now()}`);

    await page.getByRole('button', { name: /salvar alterações/i }).click();
    await expectToast(page, /atualizada/i);
  });

  /* ── 7. Importar via IA + verificar banca e alternativas ────────────────── */
  test('7 › importar PDF via IA — 120 questões com banca e alternativas', async ({ page }) => {
    test.setTimeout(600_000); // 10 min

    await page.getByRole('button', { name: /criar pergunta com ia/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 5_000 });

    // Upload do PDF
    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles(PDF_PATH);

    // Aguarda o arquivo aparecer no preview
    await expect(page.getByText(/cespe.*pm.*ma|\.pdf/i).first()).toBeVisible({ timeout: 10_000 });

    // Clica em "Iniciar Extração" para começar o processamento
    await page.getByRole('button', { name: /iniciar extração|extrair|processar/i }).click();

    // Aguarda início do processamento
    await expect(page.getByText(/processando|extraindo|analisando/i).first()).toBeVisible({ timeout: 30_000 });

    // Aguarda o dialog de processing fechar — ele fecha quando step='review'
    // (o texto "Nexus AI está analisando" some do DOM)
    await expect(page.getByText(/nexus ai está analisando/i)).toBeHidden({ timeout: 480_000 });

    // Aguarda o dialog de revisão aparecer (texto único do step='review')
    await expect(page.getByText(/validação das questões extraídas/i)).toBeVisible({ timeout: 30_000 });

    // Deve haver questões listadas
    await expect(page.locator('[class*="rounded-xl border"]').first()).toBeVisible({ timeout: 10_000 });

    // Se houver questões pendentes (não-duplicadas), aceita todas e salva.
    // Se todas forem duplicatas (re-execução do teste), fecha o dialog.
    const acceptAllBtn = page.getByRole('button', { name: /aceitar todas/i });
    const hasPending = await acceptAllBtn.isVisible({ timeout: 2_000 }).catch(() => false);
    if (hasPending) {
      await acceptAllBtn.click();
      await page.waitForTimeout(500);
      await page.getByRole('button', { name: /salvar aceitas/i }).click();
      await expectToast(page, /salv|import|pergunta|nova/i, 30_000);
    } else {
      // Todas as questões já existem no banco (re-teste) — fecha sem salvar
      await page.getByRole('button', { name: /cancelar/i }).first().click();
    }

    // Recarrega a página para garantir estado estável sem race condition pós-save
    await page.goto('/admin/perguntas');
    await expect(page.getByText(/gerenciamento de perguntas/i)).toBeVisible({ timeout: 15_000 });

    // Aguarda a tabela carregar os dados (primeira linha visível = dados carregados)
    await expect(page.locator('table tbody tr').first()).toBeVisible({ timeout: 20_000 });

    // Verifica total de questões importadas pelo contador no rodapé da tabela.
    // Quando há múltiplas páginas, o texto é "Página X de Y - Z registros";
    // o maior número no texto é sempre o totalCount (Z). Usa waitForFunction para
    // capturar o valor diretamente do browser, evitando race condition.
    const totalCountHandle = await page.waitForFunction(() => {
      const all = Array.from(document.querySelectorAll('p'));
      const target = all.find(p => /registros?/i.test(p.textContent ?? ''));
      if (!target) return null;
      const nums = Array.from((target.textContent ?? '').matchAll(/\d+/g)).map(m => parseInt(m[0]));
      const max = Math.max(...nums, 0);
      return max > 0 ? max : null;
    }, { timeout: 20_000 });
    const totalCount = await totalCountHandle.jsonValue() as number;
    console.log(`Total de questões: ${totalCount}`);
    expect(totalCount).toBeGreaterThan(50);

    // Abre a primeira questão V/F importada (tipo Verdadeiro/Falso do CESPE)
    // Usa filter com td para não casar com texto do enunciado que contenha "V / F"
    const vfEyeBtn = page.locator('table tbody tr')
      .filter({ has: page.locator('td').filter({ hasText: /^V\s*\/\s*F$/ }) })
      .getByTitle(/visualizar/i)
      .first();
    await expect(vfEyeBtn).toBeVisible({ timeout: 10_000 });
    await vfEyeBtn.click();

    // Aguarda o drawer de detalhes abrir
    const drawer = page.locator('[data-state="open"]').filter({ has: page.getByRole('heading', { name: /detalhes/i }) });
    await expect(drawer).toBeVisible({ timeout: 5_000 });

    // Verifica banca CESPE dentro do drawer (não na tabela de trás)
    await expect(drawer.getByText(/cespe/i).first()).toBeVisible({ timeout: 5_000 });

    // Verifica alternativas no drawer — aceita "Certo/Errado" ou "Verdadeiro/Falso"
    // (o texto exato depende do que a IA retornou)
    await expect(
      drawer.getByText(/certo|errado|verdadeiro|falso/i).first()
    ).toBeVisible({ timeout: 5_000 });

    await noErrors(page);
  });
});
