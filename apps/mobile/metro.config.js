// Monorepo-aware Metro + NativeWind.
// watchFolders/nodeModulesPaths로 workspace 루트의 @pinvi/* 공용 패키지를 해석한다.
const { getDefaultConfig } = require('expo/metro-config');
const { withNativewind } = require('nativewind/metro');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

const styledConfig = withNativewind(config);
const resolveStyled = styledConfig.resolver.resolveRequest;

// Expo 58은 React Native의 AssetRegistry로 번들 글꼴과 이미지를 찾는다.
// react-native-css의 대체 모듈은 이 API를 내보내지 않으므로 expo-asset만 원래 경로를 쓴다.
styledConfig.resolver.resolveRequest = (context, name, platform) => {
  if (
    platform !== 'web' &&
    name === 'react-native' &&
    context.originModulePath.includes(path.sep + 'expo-asset' + path.sep)
  ) {
    const resolveOriginal = config.resolver.resolveRequest ?? context.resolveRequest;
    return resolveOriginal(context, name, platform);
  }
  return resolveStyled(context, name, platform);
};

module.exports = styledConfig;
