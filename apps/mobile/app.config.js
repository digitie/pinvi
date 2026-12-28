// Android 빌드 호스트가 제공한 Firebase 클라이언트 설정 파일만 사용한다.
// 파일이 없는 개발·CI 환경에서는 기존 Expo 설정으로 빌드한다.
module.exports = ({ config }) => {
  const googleServicesFile = process.env.PINVI_GOOGLE_SERVICES_FILE;
  if (!googleServicesFile) return config;
  return { ...config, android: { ...config.android, googleServicesFile } };
};
