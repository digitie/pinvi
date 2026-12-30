// 기기 기본 부품(글자 고르기, 시각·날짜 창)의 강조색을 Pinvi 색으로 맞춘다.
// 정하지 않으면 AppCompat의 청록색이 나온다.
const {
  AndroidConfig,
  withAndroidColors,
  withAndroidColorsNight,
  withAndroidStyles,
} = require('expo/config-plugins');

const NAME = 'pinvi_accent';
const color = (value) => (config) => {
  config.modResults = AndroidConfig.Colors.assignColorValue(config.modResults, {
    name: NAME,
    value,
  });
  return config;
};

module.exports = function withAndroidAccent(config) {
  config = withAndroidColors(config, color('#E00B41'));
  config = withAndroidColorsNight(config, color('#FFB2BE'));
  return withAndroidStyles(config, (styles) => {
    styles.modResults = AndroidConfig.Styles.assignStylesValue(styles.modResults, {
      add: true,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      name: 'colorAccent',
      value: `@color/${NAME}`,
    });
    return styles;
  });
};
