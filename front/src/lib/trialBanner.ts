/**
 * Controle do aviso "Você está no plano gratuito" (TrialBanner).
 *
 * Regra: aparece uma vez por login. Depois que o usuário fecha, não volta ao
 * trocar de página, recarregar ou abrir outra aba — só no próximo login.
 *
 * Guardamos no localStorage o id do usuário que dispensou o aviso; o login,
 * o cadastro e o logout limpam a marcação (resetTrialBannerDismissal).
 */
const STORAGE_KEY = 'nexusia_trial_banner_dismissed';

export function isTrialBannerDismissed(userId: string): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === userId;
  } catch {
    return false;
  }
}

export function dismissTrialBanner(userId: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, userId);
  } catch {
    /* storage indisponível: o aviso só some até a próxima navegação */
  }
}

export function resetTrialBannerDismissal(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
