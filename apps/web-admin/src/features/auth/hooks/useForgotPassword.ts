import { useCallback, useState } from "react";
import i18n from "@/i18n";
import { extractApiErrorMessage } from "@/lib/api";
import {
  submitForgotPassword,
  type ForgotPasswordPayload,
  type ForgotPasswordResponse,
} from "../services/forgot-password.service";

export function useForgotPassword() {
  const [isLoading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ForgotPasswordResponse | null>(null);

  const sendOtp = useCallback(async (payload: ForgotPasswordPayload) => {
    setLoading(true);
    setError(null);

    if (!payload.email.trim()) {
      const errorMsg = i18n.t("auth.emailRequired");
      setError(errorMsg);
      setLoading(false);
      throw new Error(errorMsg);
    }

    try {
      const res = await submitForgotPassword(payload);
      setData(res);
      return res;
    } catch (forgotPasswordError) {
      const message = extractApiErrorMessage(
        forgotPasswordError,
        "auth.sendOtpFailed",
      );
      setError(message);
      throw forgotPasswordError;
    } finally {
      setLoading(false);
    }
  }, []);

  return {
    sendOtp,
    data,
    isLoading,
    error,
  };
}
