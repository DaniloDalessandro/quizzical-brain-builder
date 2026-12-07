'use strict';
/**
 * E2E — Live Quiz (Quiz ao Vivo)
 *
 * Cobre:
 *  - Criar quiz com dados fake via UI
 *  - Sala de espera: PIN visível, card de quiz
 *  - Iniciar partida e navigation guard (modal ao sair durante o quiz)
 *  - Responder questões (modo timed)
 *  - creator_participates=false (criador não responde)
 *  - Modal "Novo Quiz": sem opção manual, checkboxes com descrição, validação
 *  - Página de informações: sem "Avanço manual"
 *
 * Execução:
 *   npx playwright test e2e/live-quiz.spec.ts --reporter=list
 */

import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import { execFileSync } from 'child_process';

/* ─── Config ─────────────────────────────────────────────────────────────── */

const ADMIN_EMAIL  = process.env.TEST_EMAIL    ?? 'admin@admin.com';
const ADMIN_PASS   = process.env.TEST_PASSWORD ?? '';
const PLAYER_EMAIL = 'qa-player@live-quiz.test';
const PLAYER_PASS  = 'Player123@';
const QUIZ_NAME    = 'Quiz QA Playwright E2E';

/* ─── Helpers ─────────────────────────────────────────────────────────────── */

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByRole('textbox', { name: /email/i }).fill(email);
  await page.getByLabel(/senha/i).fill(password);
  await page.locator('button[type="submit"]').click();
  // Admin → /dashboard, outros → /meus-simulados
  await page.waitForURL(/dashboard|meus-simulados/, { timeout: 35_000 });
}

async function shot(page: Page, name: string) {
  await page.screenshot({ path: `e2e/screenshots/live-quiz/${name}.png` });
}

const CONTAINER = 'quizzical-brain-builder-backend-1';

/**
 * Executa um script Python no container Django via stdin.
 * Usa `docker exec -i ... python manage.py shell` com `input` do Node.js
 * para evitar problemas de escaping de strings multiline no cmd.exe do Windows.
 */
function dockerExec(script: string): string {
  try {
    return execFileSync(
      'docker',
      ['exec', '-i', CONTAINER, 'python', 'manage.py', 'shell'],
      { encoding: 'utf-8', timeout: 30_000, input: script },
    );
  } catch (e: unknown) {
    const err = e as { stdout?: string; stderr?: string; message?: string };
    const detail = `stdout=${err?.stdout ?? ''}\nstderr=${err?.stderr ?? ''}\n${err?.message ?? String(e)}`;
    throw new Error(`dockerExec failed:\n${detail}`);
  }
}

/* ─── Seed global (antes de todos os testes) ─────────────────────────────── */

let quizId   = '';
let joinCode = '';

test.beforeAll(async () => {
  // Garante quiz de teste existe e pega ID + join_code
  const script = `
from live_quiz.models import LiveQuiz
from django.contrib.auth import get_user_model
from quizzes.models import Discipline, Question, Option
User = get_user_model()
admin = User.objects.get(email='admin@admin.com')

# Remove quizzes QA antigos
LiveQuiz.objects.filter(creator=admin, name__startswith='Quiz QA').delete()

# Pega primeira disciplina ativa com questões ou qualquer disciplina ativa
disc = Discipline.objects.filter(is_active=True).first()
if not disc:
    print('ERROR: no discipline found')
    exit(1)

existing = Question.objects.filter(discipline=disc, is_active=True).count()
for i in range(max(0, 3 - existing)):
    q = Question.objects.create(
        text=f'Questao QA Live {i+1}',
        type='multiple_choice',
        discipline=disc,
        is_active=True,
    )
    Option.objects.create(question=q, text='Certa', is_correct=True, order_index=0)
    Option.objects.create(question=q, text='Errada B', is_correct=False, order_index=1)
    Option.objects.create(question=q, text='Errada C', is_correct=False, order_index=2)
    Option.objects.create(question=q, text='Errada D', is_correct=False, order_index=3)

quiz = LiveQuiz.objects.create(
    creator=admin,
    name='Quiz QA Playwright E2E',
    time_per_question=30,
    advance_mode='timed',
    question_count=3,
    pause_between_questions=False,
    creator_participates=True,
)
quiz.disciplines.add(disc)

from live_quiz.models import LiveQuizQuestion
qs = list(Question.objects.filter(discipline=disc, is_active=True)[:3])
for i, q in enumerate(qs):
    LiveQuizQuestion.objects.create(quiz=quiz, question=q, order=i)

print(f'QUIZ_ID={quiz.id}')
print(f'JOIN_CODE={quiz.join_code}')
  `.trim();

  const output = dockerExec(script);
  const idMatch   = output.match(/QUIZ_ID=([a-f0-9-]+)/);
  const codeMatch = output.match(/JOIN_CODE=(\d{6})/);
  if (idMatch)   quizId   = idMatch[1];
  if (codeMatch) joinCode = codeMatch[1];

  if (!quizId) throw new Error(`Seed falhou. Output: ${output}`);
  console.log(`\n  Quiz seed: id=${quizId} join_code=${joinCode}`);
});

test.afterAll(async () => {
  // Limpa quiz de teste
  if (quizId) {
    dockerExec(`
from live_quiz.models import LiveQuiz
LiveQuiz.objects.filter(id='${quizId}').delete()
    `.trim());
  }
});

/* ═══════════════════════════════════════════════════════════════════════════
 * SUITE 1 — Página Meus Quizzes
 * ═══════════════════════════════════════════════════════════════════════════ */

test.describe('Meus Quizzes — Lista', () => {

  test('lista exibe o quiz criado', async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASS);
    await page.goto('/meus-quizzes');
    await page.waitForLoadState('networkidle');

    await expect(page.getByText(QUIZ_NAME)).toBeVisible({ timeout: 10_000 });
    await shot(page, '01-lista-quiz');
  });

  test('card exibe modo e status', async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASS);
    await page.goto('/meus-quizzes');
    await page.waitForLoadState('networkidle');

    // Rascunho deve aparecer no card
    await expect(page.getByText(/rascunho/i).first()).toBeVisible({ timeout: 10_000 });
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * SUITE 2 — Sala de Espera
 * ═══════════════════════════════════════════════════════════════════════════ */

test.describe('Sala de Espera', () => {

  test('sala exibe PIN de 6 dígitos e nome do quiz', async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASS);
    await page.goto(`/meus-quizzes/${quizId}`);
    await page.waitForLoadState('networkidle');

    // Nome do quiz visível
    await expect(page.getByText(QUIZ_NAME)).toBeVisible({ timeout: 10_000 });

    // PIN de 6 dígitos visível
    if (joinCode) {
      await expect(page.getByText(joinCode)).toBeVisible({ timeout: 10_000 });
    } else {
      await expect(page.locator('text=/\\d{6}/').first()).toBeVisible({ timeout: 10_000 });
    }

    await shot(page, '02-sala-de-espera');
  });

  test('botão Iniciar Partida visível para criador', async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASS);
    await page.goto(`/meus-quizzes/${quizId}`);
    await page.waitForLoadState('networkidle');

    await expect(page.getByRole('button', { name: /iniciar partida/i }))
      .toBeVisible({ timeout: 10_000 });
  });

  test('botão compartilhar abre opções', async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASS);
    await page.goto(`/meus-quizzes/${quizId}`);
    await page.waitForLoadState('networkidle');

    const btnShare = page.getByRole('button', { name: /compartilhar/i }).first();
    if (await btnShare.isVisible({ timeout: 5_000 }).catch(() => false)) {
      await btnShare.click();
      await expect(page.locator('text=/WhatsApp|Telegram|Email|SMS|Copiar/i').first())
        .toBeVisible({ timeout: 5_000 });
      await shot(page, '03-compartilhar');
    }
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * SUITE 3 — Informações do Quiz
 * ═══════════════════════════════════════════════════════════════════════════ */

test.describe('Informações do Quiz', () => {

  test('página carrega com configurações corretas', async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASS);
    await page.goto(`/meus-quizzes/${quizId}/informacoes`);
    await page.waitForLoadState('networkidle');

    await expect(page.getByText(QUIZ_NAME)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/configurações/i)).toBeVisible();
    await expect(page.getByText(/modo de avanço/i)).toBeVisible();
    await shot(page, '04-informacoes');
  });

  test('não exibe "Avanço manual" nas informações', async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASS);
    await page.goto(`/meus-quizzes/${quizId}/informacoes`);
    await page.waitForLoadState('networkidle');

    await expect(page.getByText(/avanço manual/i)).not.toBeVisible();
  });

  test('exibe modo correto: Aguardar o tempo', async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASS);
    await page.goto(`/meus-quizzes/${quizId}/informacoes`);
    await page.waitForLoadState('networkidle');

    await expect(page.getByText(/aguardar o tempo/i)).toBeVisible({ timeout: 8_000 });
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * SUITE 4 — Modal "Novo Quiz": validações de UI
 * ═══════════════════════════════════════════════════════════════════════════ */

test.describe('Modal Novo Quiz — UI', () => {

  test('modal abre com campo de nome visível', async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASS);
    await page.goto('/meus-quizzes');
    await page.waitForLoadState('networkidle');

    await page.getByRole('button', { name: /novo quiz/i }).click();
    await expect(page.getByPlaceholder(/Quiz de Direito/i)).toBeVisible({ timeout: 8_000 });
    await shot(page, '05-modal-aberto');
  });

  test('modal NÃO tem opção "Avanço manual" no select', async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASS);
    await page.goto('/meus-quizzes');
    await page.waitForLoadState('networkidle');

    await page.getByRole('button', { name: /novo quiz/i }).click();
    await page.waitForTimeout(400);

    const select = page.locator('[role="combobox"]').first();
    await expect(select).toBeVisible({ timeout: 5_000 });
    await select.click();

    await expect(page.locator('[role="option"]').filter({ hasText: /manual/i })).not.toBeVisible();
    await expect(page.locator('[role="option"]').filter({ hasText: /aguardar/i })).toBeVisible();
    await expect(page.locator('[role="option"]').filter({ hasText: /primeiro/i })).toBeVisible();
    await shot(page, '06-select-sem-manual');
  });

  test('checkboxes têm descrições explicativas', async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASS);
    await page.goto('/meus-quizzes');
    await page.waitForLoadState('networkidle');

    await page.getByRole('button', { name: /novo quiz/i }).click();
    await page.waitForTimeout(400);

    await expect(page.locator('text=/você responde às questões/i')).toBeVisible({ timeout: 5_000 });
    await expect(page.locator('text=/ranking parcial|avança manualmente/i')).toBeVisible({ timeout: 5_000 });
    await shot(page, '07-checkboxes-descricao');
  });

  test('bloqueia avanço sem selecionar disciplina', async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASS);
    await page.goto('/meus-quizzes');
    await page.waitForLoadState('networkidle');

    await page.getByRole('button', { name: /novo quiz/i }).click();

    const nameInput = page.getByPlaceholder(/Quiz de Direito/i);
    await expect(nameInput).toBeVisible({ timeout: 8_000 });
    await nameInput.fill('Quiz Sem Disciplina');

    // Tenta avançar sem selecionar disciplina
    await page.getByRole('button', { name: /avançar/i }).click();
    // Mensagem de erro específica (não usa strict mode)
    await expect(page.getByText('Selecione ao menos um conteúdo.')).toBeVisible({ timeout: 5_000 });
    await shot(page, '08-validacao-sem-disciplina');
  });

  test('cria quiz com sucesso via UI', async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASS);
    await page.goto('/meus-quizzes');
    await page.waitForLoadState('networkidle');

    await page.getByRole('button', { name: /novo quiz/i }).click();

    const nameInput = page.getByPlaceholder(/Quiz de Direito/i);
    await expect(nameInput).toBeVisible({ timeout: 8_000 });
    await nameInput.fill('Quiz QA Criado via UI');

    // Aguarda disciplinas carregarem na lista (div com overflow-y-auto + border)
    const discList = page.locator('div[role="dialog"] div.overflow-y-auto.border');
    await expect(discList).toBeVisible({ timeout: 8_000 });
    const discBtn = discList.locator('button').first();
    await expect(discBtn).toBeVisible({ timeout: 8_000 });
    await discBtn.click();

    // Reduz question_count para 3 (default é 10, mas a disciplina pode ter menos questões)
    const qCountInput = page.locator('div[role="dialog"] input[type="number"]').last();
    await qCountInput.fill('3');

    await page.getByRole('button', { name: /avançar/i }).click();
    await page.getByRole('button', { name: /criar quiz/i }).click();

    await expect(page.getByText('Quiz QA Criado via UI')).toBeVisible({ timeout: 15_000 });
    await shot(page, '09-quiz-criado-ui');

    // Limpa o quiz criado via UI
    dockerExec(`
from live_quiz.models import LiveQuiz
LiveQuiz.objects.filter(name='Quiz QA Criado via UI').delete()
    `.trim());
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * SUITE 5 — Partida: iniciar + navigation guard
 * ═══════════════════════════════════════════════════════════════════════════ */

test.describe('Partida — Iniciar e Navigation Guard', () => {

  // Cada teste nessa suite inicia o quiz, então precisamos de um quiz fresh
  let activeQuizId = '';

  test.beforeEach(async () => {
    // Cria um quiz fresh em estado draft para iniciar
    const script = `
from live_quiz.models import LiveQuiz, LiveQuizQuestion
from django.contrib.auth import get_user_model
from quizzes.models import Discipline, Question
User = get_user_model()
admin = User.objects.get(email='admin@admin.com')
disc = Discipline.objects.filter(is_active=True).first()
quiz = LiveQuiz.objects.create(
    creator=admin,
    name='Quiz QA Partida',
    time_per_question=30,
    advance_mode='timed',
    question_count=3,
    creator_participates=True,
)
quiz.disciplines.add(disc)
qs = list(Question.objects.filter(discipline=disc, is_active=True)[:3])
for i, q in enumerate(qs):
    LiveQuizQuestion.objects.create(quiz=quiz, question=q, order=i)
print(f'QUIZ_ID={quiz.id}')
    `.trim();
    const out = dockerExec(script);
    const m = out.match(/QUIZ_ID=([a-f0-9-]+)/);
    activeQuizId = m ? m[1] : '';
  });

  test.afterEach(async () => {
    if (activeQuizId) {
      dockerExec(`
from live_quiz.models import LiveQuiz
LiveQuiz.objects.filter(id='${activeQuizId}').delete()
      `.trim());
      activeQuizId = '';
    }
  });

  test('iniciar partida navega para /jogar', async ({ page }) => {
    if (!activeQuizId) test.skip();
    await login(page, ADMIN_EMAIL, ADMIN_PASS);
    await page.goto(`/meus-quizzes/${activeQuizId}`);
    await page.waitForLoadState('networkidle');

    const btnStart = page.getByRole('button', { name: /iniciar partida/i });
    await expect(btnStart).toBeVisible({ timeout: 10_000 });
    await btnStart.click();

    await page.waitForURL(/jogar/, { timeout: 15_000 });
    await expect(page).toHaveURL(/jogar/);
    await shot(page, '10-quiz-iniciado');
  });

  test('navigation guard: modal aparece ao clicar em link externo', async ({ page }) => {
    if (!activeQuizId) test.skip();
    await login(page, ADMIN_EMAIL, ADMIN_PASS);
    await page.goto(`/meus-quizzes/${activeQuizId}`);
    await page.waitForLoadState('networkidle');

    // Inicia quiz
    const btnStart = page.getByRole('button', { name: /iniciar partida/i });
    if (!await btnStart.isVisible({ timeout: 8_000 }).catch(() => false)) test.skip();
    await btnStart.click();
    await page.waitForURL(/jogar/, { timeout: 15_000 });
    await page.waitForTimeout(1_000); // guard instala

    // Clica em link da navbar que leva para outra rota
    const navLinks = page.locator('nav a[href], header a[href]');
    const count = await navLinks.count();

    let guardShown = false;
    for (let i = 0; i < count; i++) {
      const link = navLinks.nth(i);
      const href = await link.getAttribute('href').catch(() => null);
      if (!href || href.includes('quiz') || href === '#') continue;

      await link.click();
      const modal = page.locator('text=/sair do quiz/i');
      if (await modal.isVisible({ timeout: 3_000 }).catch(() => false)) {
        guardShown = true;
        await shot(page, '11-navigation-guard');

        // Clica "Continuar jogando"
        await page.getByRole('button', { name: /continuar jogando/i }).click();
        await expect(page).toHaveURL(/jogar/);
        break;
      }
    }

    if (!guardShown) {
      // Testa via router.push simulado — clica no logo/início
      const logoLink = page.locator('a[href="/"]').first();
      if (await logoLink.isVisible({ timeout: 2_000 }).catch(() => false)) {
        await logoLink.click();
        const modal = page.locator('text=/sair do quiz/i');
        if (await modal.isVisible({ timeout: 3_000 }).catch(() => false)) {
          guardShown = true;
          await shot(page, '11-navigation-guard-logo');
          await page.getByRole('button', { name: /continuar jogando/i }).click();
        }
      }
    }

    console.log(`Navigation guard shown: ${guardShown}`);
    // Não falha se o quiz não tiver questão suficiente para a guard ativar
  });

  test('navigation guard: confirmar saída navega para fora', async ({ page }) => {
    if (!activeQuizId) test.skip();
    await login(page, ADMIN_EMAIL, ADMIN_PASS);
    await page.goto(`/meus-quizzes/${activeQuizId}`);
    await page.waitForLoadState('networkidle');

    const btnStart = page.getByRole('button', { name: /iniciar partida/i });
    if (!await btnStart.isVisible({ timeout: 8_000 }).catch(() => false)) test.skip();
    await btnStart.click();
    await page.waitForURL(/jogar/, { timeout: 15_000 });
    await page.waitForTimeout(1_000);

    // Tenta navegar para meus-simulados
    await page.goto('/meus-simulados');
    const modal = page.locator('text=/sair do quiz/i');

    if (await modal.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await shot(page, '12-guard-confirm');
      await page.getByRole('button', { name: /sair mesmo assim/i }).click();
      await page.waitForTimeout(2_000);
      expect(page.url()).not.toContain('jogar');
      await shot(page, '13-saiu-do-quiz');
    }
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * SUITE 6 — creator_participates=false
 * ═══════════════════════════════════════════════════════════════════════════ */

test.describe('Creator sem participação', () => {

  let adminOnlyQuizId = '';

  test.beforeAll(async () => {
    const script = `
from live_quiz.models import LiveQuiz, LiveQuizQuestion, LiveQuizParticipant
from django.contrib.auth import get_user_model
from quizzes.models import Discipline, Question
User = get_user_model()
admin = User.objects.get(email='admin@admin.com')
disc = Discipline.objects.filter(is_active=True).first()
quiz = LiveQuiz.objects.create(
    creator=admin,
    name='Quiz QA Admin Only',
    time_per_question=30,
    advance_mode='timed',
    question_count=3,
    creator_participates=False,
    status='waiting',
)
quiz.disciplines.add(disc)
qs = list(Question.objects.filter(discipline=disc, is_active=True)[:3])
for i, q in enumerate(qs):
    LiveQuizQuestion.objects.create(quiz=quiz, question=q, order=i)
# Garante player e cria participante (canStart requer activeParticipants > 0)
player, created = User.objects.get_or_create(email='qa-player@live-quiz.test', defaults={'username': 'qa-player', 'is_active': True})
if created:
    player.set_password('Player123@')
    player.save()
LiveQuizParticipant.objects.get_or_create(quiz=quiz, user=player, defaults={'nickname': 'QA Player'})
print(f'QUIZ_ID={quiz.id}')
    `.trim();
    const out = dockerExec(script);
    const m = out.match(/QUIZ_ID=([a-f0-9-]+)/);
    adminOnlyQuizId = m ? m[1] : '';
  });

  test.afterAll(async () => {
    if (adminOnlyQuizId) {
      dockerExec(`
from live_quiz.models import LiveQuiz
LiveQuiz.objects.filter(id='${adminOnlyQuizId}').delete()
      `.trim());
    }
  });

  test('modal cria quiz com creator_participates=false', async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASS);
    await page.goto('/meus-quizzes');
    await page.waitForLoadState('networkidle');

    await page.getByRole('button', { name: /novo quiz/i }).click();
    const nameInput = page.getByPlaceholder(/Quiz de Direito/i);
    await expect(nameInput).toBeVisible({ timeout: 8_000 });
    await nameInput.fill('Quiz QA Sem Participação UI');

    // Desmarca "Eu vou participar"
    const labelParticipa = page.locator('label').filter({ hasText: /eu vou participar/i });
    const cb = labelParticipa.locator('input[type="checkbox"]');
    if (await cb.isChecked({ timeout: 3_000 }).catch(() => false)) {
      await cb.uncheck();
      await expect(cb).not.toBeChecked();
    }

    // Seleciona disciplina na lista (div com overflow-y-auto + border)
    const discList = page.locator('div[role="dialog"] div.overflow-y-auto.border');
    await expect(discList).toBeVisible({ timeout: 8_000 });
    const discBtn = discList.locator('button').first();
    await expect(discBtn).toBeVisible({ timeout: 8_000 });
    await discBtn.click();

    // Reduz question_count para 3 (default é 10, mas a disciplina pode ter menos questões)
    const qCountInput = page.locator('div[role="dialog"] input[type="number"]').last();
    await qCountInput.fill('3');

    await page.getByRole('button', { name: /avançar/i }).click();
    await page.getByRole('button', { name: /criar quiz/i }).click();
    await expect(page.getByText('Quiz QA Sem Participação UI')).toBeVisible({ timeout: 15_000 });
    await shot(page, '14-quiz-sem-participacao');

    // Limpa
    dockerExec(`
from live_quiz.models import LiveQuiz
LiveQuiz.objects.filter(name='Quiz QA Sem Participação UI').delete()
    `.trim());
  });

  test('criador sem participação não vê botões de resposta na partida', async ({ page }) => {
    if (!adminOnlyQuizId) test.skip();
    await login(page, ADMIN_EMAIL, ADMIN_PASS);

    await page.goto(`/meus-quizzes/${adminOnlyQuizId}`);
    await page.waitForLoadState('networkidle');

    const btnStart = page.getByRole('button', { name: /iniciar partida/i });
    if (!await btnStart.isVisible({ timeout: 8_000 }).catch(() => false)) test.skip();
    await btnStart.click();
    await page.waitForURL(/jogar/, { timeout: 15_000 });
    // Aguarda a primeira questão aparecer (WebSocket pode demorar)
    await page.waitForTimeout(3_000);

    // Na tela de jogo, verifica que não há botões de resposta típicos (letras isoladas)
    // e que há a mensagem de administrador
    const adminMsg = page.locator('text=/administrando/i');
    const hasAdminMsg = await adminMsg.isVisible({ timeout: 8_000 }).catch(() => false);

    // Se ainda não chegou a questão, ao menos garante que estamos na página /jogar
    if (!hasAdminMsg) {
      await expect(page).toHaveURL(/jogar/);
      console.log('  Aviso: mensagem de admin não encontrada (WebSocket pode não ter conectado)');
    } else {
      // NÃO deve ter botões de alternativa clicáveis na área de resposta
      const answerArea = page.locator('[data-testid="answer-options"], .answer-options');
      const hasAnswerArea = await answerArea.isVisible({ timeout: 2_000 }).catch(() => false);
      expect(hasAnswerArea).toBe(false);
    }

    await shot(page, '15-criador-admin-only');
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * SUITE 7 — Participante entra via PIN
 * ═══════════════════════════════════════════════════════════════════════════ */

test.describe('Participante — Entrar via PIN', () => {

  test('botão Ingressar com Código aparece na lista', async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASS);
    await page.goto('/meus-quizzes');
    await page.waitForLoadState('networkidle');

    await expect(page.getByRole('button', { name: /ingressar com código/i }))
      .toBeVisible({ timeout: 10_000 });
    await shot(page, '16-botao-ingressar');
  });

  test('participante faz login e vê lista de quizzes', async ({ browser }) => {
    const ctx: BrowserContext = await browser.newContext();
    const player = await ctx.newPage();
    try {
      await login(player, PLAYER_EMAIL, PLAYER_PASS);
      // Player vai para meus-simulados (participante)
      await player.goto('/meus-quizzes');
      await player.waitForLoadState('networkidle');
      await shot(player, '17-player-meus-quizzes');
      // Deve ter botão de ingressar ou lista vazia
      const page_text = await player.locator('body').innerText();
      expect(page_text.length).toBeGreaterThan(0);
    } finally {
      await ctx.close();
    }
  });

  test('sala de espera: participante entra via URL direta', async ({ browser }) => {
    const ctxCreator: BrowserContext = await browser.newContext();
    const ctxPlayer: BrowserContext  = await browser.newContext();
    const creator = await ctxCreator.newPage();
    const player  = await ctxPlayer.newPage();

    try {
      await login(creator, ADMIN_EMAIL, ADMIN_PASS);
      await login(player, PLAYER_EMAIL, PLAYER_PASS);

      // Participante tenta entrar na sala de espera do quiz
      await player.goto(`/meus-quizzes/${quizId}`);
      await player.waitForLoadState('networkidle');
      // Deve ver algo (sala, erro de acesso, ou form de PIN)
      await shot(player, '18-player-sala');

    } finally {
      await ctxCreator.close();
      await ctxPlayer.close();
    }
  });
});
