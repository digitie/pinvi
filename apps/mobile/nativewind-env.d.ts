/// <reference types="react-native-css/types" />

// TypeScript 6은 형식 없는 CSS import를 오류로 본다. Expo가 만드는 expo-env.d.ts는 저장소에 없다.
declare module '*.css';
