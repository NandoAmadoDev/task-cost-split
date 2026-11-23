import axios from "axios";

export function getErrorMessage(
  error: unknown
): string {
  if (axios.isAxiosError(error)) {
    if (!error.response) {
      return "Não foi possível conectar à API. Verifique sua conexão e tente novamente.";
    }

    const status = error.response.status;

    if (status === 400 || status === 422) {
      return "Verifique os dados informados.";
    }

    if (status === 401) {
      return "E-mail ou senha inválidos.";
    }

    if (status === 409) {
      return "Este e-mail já está cadastrado.";
    }

    if (status >= 500) {
      return "O servidor está indisponível no momento.";
    }
  }

  return "Ocorreu um erro inesperado. Tente novamente.";
}