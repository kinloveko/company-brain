import { createContext, useContext } from "react";

export type Mode = "light" | "dark";

export const ThemeContext = createContext<Mode>("light");

export function useMode(): Mode {
  return useContext(ThemeContext);
}
