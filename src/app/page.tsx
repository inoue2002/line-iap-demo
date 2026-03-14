"use client";

import { useLiff } from "@/contexts/LiffProvider";

export default function Home() {
  const { isReady, isLoggedIn, login, profile, error } = useLiff();

  if (!isReady) {
    return (
      <div className="min-h-screen flex flex-col justify-center items-center bg-gradient-to-br from-green-500 to-green-600 text-white">
        <div className="w-10 h-10 border-3 border-white/30 border-t-white rounded-full animate-spin mb-4"></div>
        <p>Loading LIFF...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex justify-center items-center bg-red-50 p-4">
        <div className="bg-white p-8 rounded-xl shadow-lg text-center max-w-sm w-full">
          <h1 className="text-red-600 mb-4 text-xl font-semibold">エラー</h1>
          <p className="text-gray-600">{error}</p>
        </div>
      </div>
    );
  }

  if (!isLoggedIn) {
    return (
      <div className="min-h-screen flex justify-center items-center bg-gradient-to-br from-green-500 to-green-600 p-4">
        <div className="bg-white p-8 rounded-xl shadow-2xl text-center max-w-sm w-full">
          <h1 className="text-gray-800 mb-4 text-3xl font-semibold">
            LINE IAP Demo
          </h1>
          <p className="text-gray-600 mb-8 leading-relaxed">
            LINEアカウントでログインしてご利用ください
          </p>
          <button
            className="bg-green-500 hover:bg-green-600 text-white border-none px-6 py-3 rounded-lg text-base font-semibold cursor-pointer transition-colors w-full"
            onClick={() => login()}
          >
            LINEでログイン
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-green-500 text-white p-4">
        <h1 className="text-lg font-semibold">LINE IAP Demo</h1>
      </header>

      <main className="p-4">
        <div className="bg-white rounded-xl shadow p-6">
          <div className="flex items-center gap-4 mb-6">
            {profile?.pictureUrl && (
              <img
                src={profile.pictureUrl}
                alt={profile.displayName}
                className="w-12 h-12 rounded-full"
              />
            )}
            <div>
              <p className="font-semibold text-gray-800">
                {profile?.displayName}
              </p>
              <p className="text-sm text-gray-500">ログイン中</p>
            </div>
          </div>
          <p className="text-gray-600">
            アプリ内課金のデモページです。
          </p>
        </div>
      </main>
    </div>
  );
}
