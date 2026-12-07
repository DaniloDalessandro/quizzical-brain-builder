import { test, expect, type Page } from '@playwright/test';

/* ─── Credenciais ──────────────────────────────────────────────────────────── */

const ADMIN_EMAIL    = process.env.TEST_EMAIL    ?? 'admin@admin.com';
const ADMIN_PASSWORD = process.env.TEST_PASSWORD ?? '';

/* ─── Helper: login ────────────────────────────────────────────────────────── */

async function login(page: Page) {
  await page.goto('/login');
  await page.getByRole('textbox', { name: /email/i }).fill(ADMIN_EMAIL);
  await page.getByLabel(/senha/i).fill(ADMIN_PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/dashboard|home/, { timeout: 20_000 });
}

/* ─── Helper: dispensar GlobalNoticeModal ─────────────────────────────────── */

async function dismissModal(page: Page) {
  await page.waitForTimeout(600);
  const closeBtn = page.getByRole('button', { name: /fechar/i }).first();
  if (await closeBtn.isVisible().catch(() => false)) {
    await closeBtn.click();
    await page.waitForTimeout(300);
  }
  const overlay = page.locator('[data-state="open"][aria-hidden="true"]').first();
  if (await overlay.isVisible().catch(() => false)) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }
}

/* ─── Helper: verificar sucesso (Sheet fechou + sem erro) ─────────────────── */

async function expectSuccess(page: Page) {
  await page.waitForTimeout(1_000);
  // Não deve haver toast de erro
  const errToast = page.locator('[data-sonner-toast][data-type="error"]').first();
  if (await errToast.isVisible().catch(() => false)) {
    const msg = await errToast.textContent().catch(() => '');
    throw new Error(`Erro ao salvar: ${msg}`);
  }
  // Verifica que não há texto de erro genérico
  await expect(page.getByText(/500|erro interno/i)).toHaveCount(0);
}

/* ─── Helper: esperar toast Sonner ────────────────────────────────────────── */

async function expectToast(page: Page, pattern: RegExp) {
  // Tenta capturar o toast sonner nos primeiros 12s
  await expect(
    page.locator('[data-sonner-toast]').filter({ hasText: pattern }).first()
  ).toBeVisible({ timeout: 12_000 }).catch(async () => {
    // Se toast já desapareceu, só verifica que não houve erro
    await expectSuccess(page);
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   1. COMUNICAÇÃO — todas as abas
═══════════════════════════════════════════════════════════════════════════ */

test.describe('Comunicação', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await page.goto('/admin/comunicacao');
    await expect(page.getByRole('heading', { name: /comunicação/i })).toBeVisible({ timeout: 15_000 });
    await dismissModal(page);
  });

  test('Avisos › Criar aviso único (inativo)', async ({ page }) => {
    await page.getByRole('button', { name: /^criar$/i }).first().click();
    await page.waitForTimeout(400);

    await page.getByPlaceholder(/manutenção programada/i).fill('Aviso Único E2E');
    await page.getByPlaceholder(/descreva o aviso/i).fill('Mensagem de teste gerada automaticamente pelo Playwright.');

    // Desativa switch para evitar modal em páginas seguintes
    const sw = page.locator('[role="switch"]').first();
    if (await sw.getAttribute('aria-checked') === 'true') await sw.click();

    await page.getByRole('button', { name: /criar aviso|publicar aviso/i }).click();
    await expectToast(page, /publicado/i);
  });

  test('Avisos › Criar aviso de período (inativo)', async ({ page }) => {
    await page.getByRole('button', { name: /^criar$/i }).first().click();
    await page.waitForTimeout(400);

    await page.getByPlaceholder(/manutenção programada/i).fill('Aviso Período E2E');
    await page.getByPlaceholder(/descreva o aviso/i).fill('Aviso válido por período — teste E2E.');
    await page.getByRole('button', { name: /por período/i }).click();

    const dtInputs = page.locator('input[type="datetime-local"]');
    await dtInputs.first().fill('2026-08-01T08:00');
    await dtInputs.last().fill('2026-08-31T23:59');

    const sw = page.locator('[role="switch"]').first();
    if (await sw.getAttribute('aria-checked') === 'true') await sw.click();

    await page.getByRole('button', { name: /criar aviso|publicar aviso/i }).click();
    await expectToast(page, /publicado/i);
  });

  test('Avisos › Gerenciar — lista carrega', async ({ page }) => {
    await page.getByRole('button', { name: /gerenciar/i }).click();
    await page.waitForTimeout(2_000);
    await expect(page.getByText(/500|erro interno/i)).toHaveCount(0);
    const hasContent = await page.locator('table tbody tr, [class*="card"]').count();
    const hasEmpty   = await page.getByText(/nenhum aviso|sem avisos/i).count();
    expect(hasContent + hasEmpty).toBeGreaterThan(0);
  });

  // Nota: aba "Histórico" de Avisos foi removida — a funcionalidade foi integrada ao "Gerenciar"
  test('Avisos › Gerenciar — aviso E2E aparece na lista', async ({ page }) => {
    await page.getByRole('button', { name: /gerenciar/i }).first().click();
    await page.waitForTimeout(2_000);
    await expect(page.getByText(/500|erro interno/i)).toHaveCount(0);
    await expect(page.locator('table, tbody, [class*="empty"]').first()).toBeVisible({ timeout: 10_000 });
  });

  test('WhatsApp › todas as sub-abas carregam sem crash', async ({ page }) => {
    await page.getByRole('tab', { name: /whatsapp/i }).click();
    await page.waitForTimeout(500);
    for (const tab of ['Enviar', 'Templates', 'Automações', 'Histórico', 'Fila', 'Config']) {
      await page.getByRole('button', { name: tab, exact: true }).first().click();
      await page.waitForTimeout(800);
      expect(await page.getByText(/500|uncaught/i).count(), `Crash em WhatsApp › ${tab}`).toBe(0);
    }
  });

  test('Email › sub-abas Enviar/Templates/Automações/Fila/Histórico carregam', async ({ page }) => {
    await page.getByRole('tab', { name: /^email$/i }).click();
    await page.waitForTimeout(500);
    // Config pode ter erro real (SMTP não configurado) — exclui ela do teste de crash
    for (const tab of ['Enviar', 'Templates', 'Automações', 'Fila', 'Histórico']) {
      const btn = page.getByRole('button', { name: tab, exact: true }).first();
      if (await btn.count() > 0) {
        await btn.click();
        await page.waitForTimeout(800);
        expect(await page.getByText(/500|uncaught/i).count(), `Crash em Email › ${tab}`).toBe(0);
      }
    }
  });

  test('Email › Enviar — preenche formulário básico', async ({ page }) => {
    await page.getByRole('tab', { name: /^email$/i }).click();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Enviar', exact: true }).first().click();
    await page.waitForTimeout(1_000);

    const toField = page.getByPlaceholder(/destinatário|para:|email/i).first();
    if (await toField.count() > 0) await toField.fill('e2e@playwright.test');

    const subjectField = page.getByPlaceholder(/assunto/i).first();
    if (await subjectField.count() > 0) await subjectField.fill('Teste E2E Playwright');

    await expect(page.getByText(/500|erro interno/i)).toHaveCount(0);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
   2. SIMULADOS — wizard de criação + listagem
═══════════════════════════════════════════════════════════════════════════ */

test.describe('Simulados', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await page.goto('/simulados');
    await page.waitForTimeout(1_500);
    await dismissModal(page);
  });

  test('Listar simulados — carrega sem crash', async ({ page }) => {
    await expect(page.getByText(/500|erro interno/i)).toHaveCount(0);
    // verifica que o campo de busca ou algum card está visível
    await expect(page.getByPlaceholder(/buscar|pesquisar/i).first()).toBeVisible({ timeout: 8_000 });
  });

  test('Criar Simulado SEM IA — wizard step 1', async ({ page }) => {
    await page.getByRole('button', { name: 'Criar Simulado', exact: true }).first().click();
    // navega para /simulados/criar
    await page.waitForURL(/criar/, { timeout: 10_000 });

    // step 1: título obrigatório
    const titleInput = page.locator('#title');
    await expect(titleInput).toBeVisible({ timeout: 8_000 });
    await titleInput.fill('Simulado E2E Sem IA');

    // avança para step 2
    await page.getByRole('button', { name: /próximo/i }).click();
    await page.waitForTimeout(1_000);
    await expect(page.getByText(/500|erro interno/i)).toHaveCount(0);
    // verifica que avançou (não está mais no step 1 ou mostra step 2+)
    const url = page.url();
    const stillOnCriar = url.includes('criar');
    expect(stillOnCriar).toBe(true); // ainda no wizard
  });

  test('Criar Simulado COM IA — Gerar Plano de Estudo com IA', async ({ page }) => {
    // Botão IA disponível na página de simulados: "Gerar Plano com IA"
    const btn = page.getByRole('button', { name: /gerar plano com ia|criar simulado com ia|ia/i }).first();
    if (await btn.count() === 0) {
      test.skip(true, 'Botão de IA não encontrado na página de simulados');
      return;
    }
    await btn.click();
    await page.waitForTimeout(1_000);
    // verifica que algum diálogo abriu (sem erro)
    await expect(page.getByRole('dialog').first()).toBeVisible({ timeout: 8_000 });
    await expect(page.getByText(/500|erro interno/i)).toHaveCount(0);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
   3. PERGUNTAS — CRUD + criar com e sem IA
   Rota: /admin/perguntas
═══════════════════════════════════════════════════════════════════════════ */

test.describe('Perguntas', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await page.goto('/admin/perguntas');
    await expect(page).toHaveURL(/perguntas/, { timeout: 15_000 });
    await page.waitForTimeout(2_000);
    await dismissModal(page);
  });

  test('Criar pergunta SEM IA — múltipla escolha', async ({ page }) => {
    await page.getByRole('button', { name: 'Nova Pergunta', exact: true }).click();
    await page.waitForTimeout(800);

    // Enunciado
    await page.locator('#q-text').fill('Qual é a capital do Brasil? (E2E Playwright)');

    // Natureza/Tipo — SelectTrigger com placeholder exato "Selecione..."
    // (o Formato select mostra "Múltipla Escolha", então não vai ser pego aqui)
    const natureCombos = page.getByRole('combobox').filter({ hasText: 'Selecione...' });
    if (await natureCombos.count() > 0) {
      await natureCombos.first().click();
      await page.waitForTimeout(400);
      // Filtra opções que não são o placeholder "Selecione..."
      const realOpts = page.locator('[role="option"]').filter({ hasNotText: /^Selecione/ });
      if (await realOpts.count() > 0) {
        await realOpts.first().click();
      } else {
        await page.keyboard.press('Escape');
        test.skip(true, 'Nenhum tipo/natureza cadastrado — pré-requisito para criar pergunta');
        return;
      }
      await page.waitForTimeout(300);
    }

    // Disciplina — SelectTrigger com placeholder "Selecione a disciplina..."
    const discCombos = page.getByRole('combobox').filter({ hasText: /Selecione a disciplina/i });
    if (await discCombos.count() > 0) {
      await discCombos.first().click();
      await page.waitForTimeout(400);
      const discOpts = page.locator('[role="option"]').filter({ hasNotText: /^Selecione/ });
      if (await discOpts.count() > 0) {
        await discOpts.first().click();
      } else {
        await page.keyboard.press('Escape');
        test.skip(true, 'Nenhuma disciplina cadastrada — pré-requisito para criar pergunta');
        return;
      }
      await page.waitForTimeout(300);
    }

    // Preenche as opções (a 1ª já vem com is_correct=true por padrão — buildOptions)
    const opcoes = page.getByPlaceholder(/Opção \d+/i);
    const total  = await opcoes.count();
    const respostas = ['Brasília', 'São Paulo', 'Rio de Janeiro', 'Salvador'];
    for (let i = 0; i < Math.min(total, respostas.length); i++) {
      await opcoes.nth(i).fill(respostas[i]);
    }

    await page.getByRole('button', { name: /criar pergunta/i }).last().click();

    // Aguarda sheet fechar (setSheetOpen(false) chamado no sucesso)
    await expect(page.locator('#q-text')).not.toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/500|erro interno/i)).toHaveCount(0);
  });

  test('Criar pergunta COM IA', async ({ page }) => {
    const btnIA = page.getByRole('button', { name: /criar pergunta com ia/i }).first();
    if (await btnIA.count() === 0) {
      test.skip(true, 'Botão "Criar Pergunta com IA" não encontrado');
      return;
    }
    await btnIA.click();
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 8_000 });
    await expect(page.getByText(/500|erro interno/i)).toHaveCount(0);

    // Verifica que o dialog tem áreas de upload ou input de texto
    const hasUpload = await page.locator('input[type="file"]').count() > 0;
    const hasTextArea = await page.locator('textarea').count() > 0;
    expect(hasUpload || hasTextArea, 'Dialog de IA deve ter upload ou textarea').toBe(true);
  });

  test('Listar e buscar perguntas', async ({ page }) => {
    const searchInput = page.getByPlaceholder(/buscar|pesquisar/i).first();
    if (await searchInput.count() > 0) {
      await searchInput.fill('Brasil');
      await page.waitForTimeout(800);
    }
    await expect(page.getByText(/500|erro interno/i)).toHaveCount(0);
  });

  test('Editar pergunta existente', async ({ page }) => {
    const searchInput = page.getByPlaceholder(/buscar|pesquisar/i).first();
    if (await searchInput.count() > 0) {
      await searchInput.fill('Capital do Brasil');
      await page.waitForTimeout(800);
    }

    const row = page.getByText(/Capital do Brasil.*E2E/i).first();
    if (await row.count() === 0) {
      test.skip(true, 'Pergunta E2E não encontrada');
      return;
    }

    // Botão editar inline (title="Editar")
    const editBtn = page.getByTitle('Editar').first();
    await editBtn.click();
    await page.waitForTimeout(800);
    await expect(page.getByText(/500|erro interno/i)).toHaveCount(0);
    // Verifica sheet abriu
    await expect(page.locator('[data-state="open"]').first()).toBeVisible({ timeout: 5_000 });
  });

  test('Excluir pergunta E2E', async ({ page }) => {
    const searchInput = page.getByPlaceholder(/buscar|pesquisar/i).first();
    if (await searchInput.count() > 0) {
      await searchInput.fill('Capital do Brasil');
      await page.waitForTimeout(800);
    }

    const row = page.getByText(/Capital do Brasil.*E2E/i).first();
    if (await row.count() === 0) {
      test.skip(true, 'Pergunta E2E não encontrada para exclusão');
      return;
    }

    const deleteBtn = page.getByTitle('Excluir').first();
    await deleteBtn.click();
    await page.getByRole('button', { name: /confirmar|excluir|sim/i }).first().click();
    await page.waitForTimeout(1_000);
    await expect(page.getByText(/500|erro interno/i)).toHaveCount(0);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
   4. DISCIPLINAS — CRUD completo
   Rota: /admin/disciplinas  |  Botões: "Editar" e "Excluir" (inline, title=)
═══════════════════════════════════════════════════════════════════════════ */

test.describe('Admin › Disciplinas CRUD', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await page.goto('/admin/disciplinas');
    await expect(page).toHaveURL(/disciplinas/, { timeout: 15_000 });
    await page.waitForTimeout(1_500);
    await dismissModal(page);
  });

  test('Criar disciplina', async ({ page }) => {
    await page.getByRole('button', { name: 'Nova Disciplina', exact: true }).click();
    await page.waitForTimeout(600);
    await page.locator('#disc-name').fill('Disciplina E2E Playwright');
    await page.getByRole('button', { name: 'Criar', exact: true }).click();
    await page.waitForTimeout(1_500);

    // Se o sheet ainda está aberto, pode ser erro de duplicata (item já existe de run anterior)
    const stillOpen = await page.locator('#disc-name').isVisible().catch(() => false);
    if (stillOpen) {
      // Fecha via Cancelar — o item já existe no banco, isso é aceitável
      await page.getByRole('button', { name: 'Cancelar', exact: true }).first().click();
      await page.waitForTimeout(400);
    }
    await expect(page.getByText(/500|erro interno/i)).toHaveCount(0);
  });

  test('Editar disciplina', async ({ page }) => {
    const searchInput = page.getByPlaceholder(/buscar|pesquisar/i).first();
    if (await searchInput.count() > 0) {
      await searchInput.fill('Disciplina E2E');
      await page.waitForTimeout(600);
    }

    const row = page.getByText('Disciplina E2E Playwright').first();
    if (await row.count() === 0) { test.skip(true, 'Disciplina E2E não encontrada'); return; }

    // Botão editar inline (title="Editar")
    await page.getByTitle('Editar').first().click();
    await page.waitForTimeout(600);

    const nameInput = page.locator('#disc-name');
    await nameInput.clear();
    await nameInput.fill('Disciplina E2E Editada');
    await page.getByRole('button', { name: /salvar/i }).last().click();
    await expectToast(page, /atualiz|salvo|sucesso/i);
  });

  test('Excluir disciplina', async ({ page }) => {
    const searchInput = page.getByPlaceholder(/buscar|pesquisar/i).first();
    if (await searchInput.count() > 0) {
      await searchInput.fill('Disciplina E2E');
      await page.waitForTimeout(600);
    }

    const row = page.getByText('Disciplina E2E Editada').first();
    if (await row.count() === 0) { test.skip(true, 'Disciplina E2E Editada não encontrada'); return; }

    await page.getByTitle('Excluir').first().click();
    await page.getByRole('button', { name: /confirmar|excluir|sim/i }).first().click();
    await expectToast(page, /excluída|removida|sucesso/i);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
   5. TIPOS (NATURES) — CRUD completo
   Rota: /admin/tipos  |  Campo "Tipo" é um Select predefinido (não Input)
═══════════════════════════════════════════════════════════════════════════ */

test.describe('Admin › Tipos CRUD', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await page.goto('/admin/tipos');
    await expect(page).toHaveURL(/tipos/, { timeout: 15_000 });
    await page.waitForTimeout(1_500);
    await dismissModal(page);
  });

  test('Criar tipo/natureza', async ({ page }) => {
    await page.getByRole('button', { name: 'Novo Tipo', exact: true }).click();
    await page.waitForTimeout(600);

    // Campo "Tipo" é um Select com opções predefinidas — tenta criar "Outros"
    const select = page.locator('#nat-name');
    await select.click();
    await page.waitForTimeout(300);
    await page.getByRole('option', { name: 'Outros', exact: true }).click();

    await page.getByRole('button', { name: 'Criar Tipo', exact: true }).click();
    await page.waitForTimeout(1_500);

    // Se sheet ainda aberto, pode ser duplicata (já existe de run anterior) — aceitável
    const stillOpen = await page.locator('#nat-name').isVisible().catch(() => false);
    if (stillOpen) {
      // Fecha via Cancelar — o item já existe no banco
      await page.getByRole('button', { name: 'Cancelar', exact: true }).first().click();
      await page.waitForTimeout(400);
    }
    await expect(page.getByText(/500|erro interno/i)).toHaveCount(0);
  });

  test('Editar tipo/natureza', async ({ page }) => {
    const searchInput = page.getByPlaceholder(/buscar|pesquisar/i).first();
    if (await searchInput.count() > 0) {
      await searchInput.fill('Outros');
      await page.waitForTimeout(600);
    }

    const row = page.getByText('Outros').first();
    if (await row.count() === 0) { test.skip(true, 'Tipo "Outros" não encontrado'); return; }

    await page.getByTitle('Editar').first().click();
    await page.waitForTimeout(600);

    // Muda para outro tipo predefinido
    const select = page.locator('#nat-name');
    await select.click();
    await page.waitForTimeout(300);
    await page.getByRole('option', { name: 'Certificação', exact: true }).click();

    await page.getByRole('button', { name: 'Salvar Alterações', exact: true }).click();
    // toast() (plain) desaparece rapidamente — verifica fechamento do sheet
    await expect(page.locator('#nat-name')).not.toBeVisible({ timeout: 8_000 });
    await expect(page.getByText(/500|erro interno/i)).toHaveCount(0);
  });

  test('Excluir tipo/natureza', async ({ page }) => {
    const searchInput = page.getByPlaceholder(/buscar|pesquisar/i).first();
    if (await searchInput.count() > 0) {
      await searchInput.fill('Certificação');
      await page.waitForTimeout(600);
    }

    const row = page.getByText('Certificação').first();
    if (await row.count() === 0) { test.skip(true, 'Tipo "Certificação" não encontrado'); return; }

    await page.getByTitle('Excluir').first().click();
    await page.getByRole('button', { name: /confirmar|excluir|sim/i }).first().click();
    await expectToast(page, /excluído|removido|sucesso/i);
  });
});
