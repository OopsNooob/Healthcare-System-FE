import { Button } from "../components/ui/button";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";

export function ErrorPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950 px-6 py-10">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 shadow-sm sm:p-9">
        <div className="mb-5 inline-flex rounded-full bg-[var(--color-brand-light)] dark:bg-lime-950/50 px-3 py-1 text-sm font-semibold text-slate-800 dark:text-lime-300">
          {t("notFound.badge", "Error 404")}
        </div>

        <div className="space-y-3">
          <h1 className="text-2xl font-bold leading-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
            {t("notFound.title", "Oops! Page not found.")}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t(
              "notFound.description",
              "The page you are looking for does not exist or was moved.",
            )}
          </p>
        </div>

        <div className="mt-7 flex flex-col gap-3 sm:flex-row">
          <Button
            onClick={() => {
              navigate("/");
            }}
            className="h-11 rounded-xl bg-[var(--color-brand)] text-slate-900 hover:bg-[var(--color-brand-hover)]"
          >
            {t("notFound.goHome", "Return to Home")}
          </Button>
          <Button
            onClick={() => {
              navigate(-1);
            }}
            className="h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            {t("notFound.goBack", "Back")}
          </Button>
        </div>
      </div>
    </div>
  );
}
