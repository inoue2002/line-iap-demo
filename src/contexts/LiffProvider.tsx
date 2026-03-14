"use client";

import liff, { type Liff } from "@line/liff";
import {
  createContext,
  ReactNode,
  useContext,
  useEffect,
  useState,
} from "react";

type Profile = {
  userId: string;
  displayName: string;
  pictureUrl?: string;
  statusMessage?: string;
};

type LiffContextType = {
  liff: Liff | null;
  error: string | null;
  isReady: boolean;
  login: (redirectUri?: string) => void;
  profile: Profile | null;
  isLoggedIn: boolean;
};

const LiffContext = createContext<LiffContextType>({
  liff: null,
  error: null,
  isReady: false,
  login: () => {},
  profile: null,
  isLoggedIn: false,
});

export const useLiff = () => useContext(LiffContext);

export function LiffProvider({ children }: { children: ReactNode }) {
  const [liffObject, setLiffObject] = useState<Liff | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState<boolean>(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false);

  const login = (redirectUri?: string) => {
    if (!liffObject) return;
    try {
      liffObject.login({ redirectUri: redirectUri || window.location.href });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "ログインエラーが発生しました"
      );
    }
  };

  useEffect(() => {
    const initLiff = async () => {
      try {
        const liffId = process.env.NEXT_PUBLIC_LIFF_ID;
        const useMock = process.env.NEXT_PUBLIC_USE_LIFF_MOCK === "true";

        if (!liffId) {
          throw new Error("LIFF IDが設定されていません");
        }

        if (useMock && process.env.NODE_ENV === "development") {
          const { LiffMockPlugin } = await import("@line/liff-mock");
          liff.use(new LiffMockPlugin());
        }

        await liff.init({
          liffId,
          // @ts-expect-error mock option is not in official types
          mock: useMock && process.env.NODE_ENV === "development",
        });

        setLiffObject(liff);

        if (process.env.NODE_ENV === "development" && useMock) {
          if (!liff.isLoggedIn()) {
            liff.login({ redirectUri: window.location.href });
          }
          try {
            const profileData = await liff.getProfile();
            setProfile(profileData);
            setIsLoggedIn(true);
          } catch {
            // mock profile error is non-critical
          }
          setIsReady(true);
          return;
        }

        liff.ready
          .then(async () => {
            setIsReady(true);
            const loggedIn = liff.isLoggedIn();
            setIsLoggedIn(loggedIn);

            if (loggedIn) {
              try {
                const profileData = await liff.getProfile();
                setProfile(profileData);
              } catch {
                // profile fetch error is non-critical
              }
            }
          })
          .catch((readyErr) => {
            setError(`liff.ready エラー: ${readyErr}`);
            setIsReady(true);
          });
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "不明なエラーが発生しました"
        );
        setLiffObject(null);
        setIsReady(true);
      }
    };

    initLiff();
  }, []);

  return (
    <LiffContext.Provider
      value={{ liff: liffObject, error, isReady, login, profile, isLoggedIn }}
    >
      {children}
    </LiffContext.Provider>
  );
}
