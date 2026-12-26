import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { I18nProvider } from "../lib/i18n";
import { ThemeProvider } from "../lib/theme";

export function renderWithProviders(ui: ReactElement) {
  return render(
    <I18nProvider>
      <ThemeProvider>{ui}</ThemeProvider>
    </I18nProvider>,
  );
}