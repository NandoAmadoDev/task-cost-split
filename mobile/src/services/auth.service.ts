import { api } from "./api";

import type {
  AuthResponse,
  SignInRequest,
  SignUpRequest,
  User,
} from "../types/auth";

export const authService = {
  async signIn(data: SignInRequest) {
    const response = await api.post<AuthResponse>(
      "/users/sign-in",
      data
    );

    return response.data;
  },

  async signUp(data: SignUpRequest) {
    const response = await api.post<AuthResponse>(
      "/users/sign-up",
      data
    );

    return response.data;
  },

  async getProfile() {
    const response = await api.get<User>(
      "/users/me"
    );

    return response.data;
  },
};