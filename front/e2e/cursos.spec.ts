import { test, expect, type Page } from '@playwright/test';

const ADMIN_EMAIL    = process.env.TEST_EMAIL    ?? 'admin@admin.com';
const ADMIN_PASSWORD = process.env.TEST_PASSWORD ?? '';

async function login(page: Page) {
  await page.goto('/login');
  await page.getByRole('textbox', { name: /email/i }).fill(ADMIN_EMAIL);
  await page.getByLabel(/senha/i).fill(ADMIN_PASSWORD);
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

test.describe('Catálogo de Cursos — CRUD Admin', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await dismissModal(page);
    await page.goto('/admin/cursos');
    await page.waitForLoadState('networkidle');
  });

  test('página carrega corretamente', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /cursos/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /novo curso/i })).toBeVisible();
  });

  test('cadastro de curso', async ({ page }) => {
    const nomeCurso = `Engenharia de Produção Teste ${Date.now()}`;

    await page.getByRole('button', { name: /novo curso/i }).click();
    await page.waitForTimeout(300);

    // Preenche nome
    await page.getByLabel(/nome/i).fill(nomeCurso);

    // Seleciona nível
    await page.getByRole('combobox').click();
    await page.getByRole('option', { name: 'Superior' }).click();

    // Salva
    await page.getByRole('button', { name: /criar curso/i }).click();
    await page.waitForTimeout(1000);

    // Verifica na tabela
    await expect(page.getByText(nomeCurso)).toBeVisible({ timeout: 5000 });
  });

  test('edição de curso', async ({ page }) => {
    // Criar primeiro
    const nomeOriginal = `Direito Teste ${Date.now()}`;
    await page.getByRole('button', { name: /novo curso/i }).click();
    await page.waitForTimeout(300);
    await page.getByLabel(/nome/i).fill(nomeOriginal);
    await page.getByRole('combobox').click();
    await page.getByRole('option', { name: 'Superior' }).click();
    await page.getByRole('button', { name: /criar curso/i }).click();
    await page.waitForTimeout(1000);

    // Editar — RowActions tem botão com title="Editar"
    const row = page.getByRole('row').filter({ hasText: nomeOriginal });
    await row.getByTitle('Editar').click();
    await page.waitForTimeout(300);

    const nomeEditado = nomeOriginal + ' Editado';
    await page.getByLabel(/nome/i).clear();
    await page.getByLabel(/nome/i).fill(nomeEditado);
    await page.getByRole('button', { name: /salvar/i }).click();
    await page.waitForTimeout(1000);

    await expect(page.getByText(nomeEditado)).toBeVisible({ timeout: 5000 });
  });

  test('desativar curso', async ({ page }) => {
    const nomeCurso = `Curso Para Desativar ${Date.now()}`;

    // Criar
    await page.getByRole('button', { name: /novo curso/i }).click();
    await page.waitForTimeout(300);
    await page.getByLabel(/nome/i).fill(nomeCurso);
    await page.getByRole('combobox').click();
    await page.getByRole('option', { name: 'MBA' }).click();
    await page.getByRole('button', { name: /criar curso/i }).click();
    await page.waitForTimeout(1000);

    // Desativar — RowActions tem botão com title="Excluir"
    const row = page.getByRole('row').filter({ hasText: nomeCurso });
    await row.getByTitle('Excluir').click();
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: /excluir/i }).click();
    await page.waitForTimeout(1000);

    // Filtro está em "Ativos" → curso desativado não aparece
    const rows = page.getByRole('row').filter({ hasText: nomeCurso });
    await expect(rows).toHaveCount(0);
  });

  test('duplicidade é impedida', async ({ page }) => {
    const nomeCurso = `Medicina Teste Dup ${Date.now()}`;

    // Criar primeira vez
    await page.getByRole('button', { name: /novo curso/i }).click();
    await page.waitForTimeout(300);
    await page.getByLabel(/nome/i).fill(nomeCurso);
    await page.getByRole('combobox').click();
    await page.getByRole('option', { name: 'Superior' }).click();
    await page.getByRole('button', { name: /criar curso/i }).click();
    await page.waitForTimeout(1000);

    // Tentar criar novamente com mesmo nome (variante)
    await page.getByRole('button', { name: /novo curso/i }).click();
    await page.waitForTimeout(300);
    await page.getByLabel(/nome/i).fill(nomeCurso.toLowerCase()); // minúsculo
    await page.getByRole('combobox').click();
    await page.getByRole('option', { name: 'Superior' }).click();
    await page.getByRole('button', { name: /criar curso/i }).click();
    await page.waitForTimeout(1000);

    // Deve aparecer toast de erro
    await expect(page.getByText(/j.* existe|duplicad|erro/i)).toBeVisible({ timeout: 5000 });
  });
});

test.describe('Dashboard — link Cursos', () => {
  test('exibe link "Cursos" no quick access', async ({ page }) => {
    await login(page);
    await dismissModal(page);
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');

    await expect(page.getByRole('link', { name: /cursos/i }).first()).toBeVisible();
  });

  test('link Cursos redireciona para /admin/cursos', async ({ page }) => {
    await login(page);
    await dismissModal(page);
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');

    const [newPage] = await Promise.all([
      page.context().waitForEvent('page'),
      page.getByRole('link', { name: /cursos/i }).first().click(),
    ]);
    await newPage.waitForLoadState('networkidle');
    await expect(newPage).toHaveURL(/admin\/cursos/);
  });
});

test.describe('Página Tipos — não foi alterada', () => {
  test('/admin/tipos carrega sem erros', async ({ page }) => {
    await login(page);
    await dismissModal(page);
    await page.goto('/admin/tipos');
    await page.waitForLoadState('networkidle');

    await expect(page.getByRole('heading', { name: /tipos/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /novo tipo/i })).toBeVisible();
    // Confirma que não há referência a "cursos" na página de tipos
    await expect(page.getByText(/novo curso/i)).not.toBeVisible();
  });
});
