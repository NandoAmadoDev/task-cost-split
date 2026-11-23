import axios from "axios";
import { Platform } from "react-native";
import * as Device from "expo-device";

const API_URL = process.env.EXPO_PUBLIC_API_URL;
const API_LAN_URL = process.env.EXPO_PUBLIC_API_LAN_URL;

function getApiURL(): string {
  if (Platform.OS === "web") {
    return API_URL || "http://localhost:3000/api/v1";
  }

  if (Platform.OS === "android") {
    if (!Device.isDevice) {
      return "http://10.0.2.2:3000/api/v1";
    }

    return API_LAN_URL || "";
  }

  return API_LAN_URL || API_URL || "";
}

const baseURL = getApiURL();

if (!baseURL) {
  throw new Error("URL da API não configurada.");
}

export const api = axios.create({
  baseURL,
  timeout: 20000,
  headers: {
    "Content-Type": "application/json",
    "Accept-Language": "pt-BR",
  },
});

export function setAuthToken(token: string | null) {
  if (token) {
    api.defaults.headers.common.Authorization =
      `Bearer ${token}`;
  } else {
    delete api.defaults.headers.common.Authorization;
  }
}
