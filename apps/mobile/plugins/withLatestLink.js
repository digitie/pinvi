const { withMainActivity } = require('expo/config-plugins');

const ON_CREATE = '    super.onCreate(null)\n';
const CODE = `    // 다시 만든 화면의 주소와 알림은 이미 연 것이다. 새로 누른 것은 onNewIntent로 온다.
    if (savedInstanceState != null ||
      (intent.flags and android.content.Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0)
      setIntent(android.content.Intent(android.content.Intent.ACTION_MAIN))
`;
const CLASS = 'class MainActivity : ReactActivity() {\n';
const NEW_INTENT = `  // 앱이 다시 시작하는 사이 누른 링크도 앱이 읽는 첫 주소로 넘긴다.
  override fun onNewIntent(intent: android.content.Intent) {
    setIntent(intent)
    super.onNewIntent(intent)
  }

  // 새 화면이 뜨는 사이 React Native가 없어지는 화면의 주소를 읽을 수 있어 비운다.
  override fun onDestroy() {
    setIntent(android.content.Intent(android.content.Intent.ACTION_MAIN))
    super.onDestroy()
  }

`;

/** Android가 화면을 새로 만들어도 이미 연 링크나 알림을 또 열지 않고, 새로 누른 것만 연다. */
module.exports = (config) =>
  withMainActivity(config, (activity) => {
    const { contents } = activity.modResults;
    if (contents.includes(NEW_INTENT)) return activity;
    if (!contents.includes(CLASS) || !contents.includes(ON_CREATE))
      throw new Error('MainActivity의 모양이 바뀌었습니다.');
    activity.modResults.contents = contents
      .replace(CLASS, () => CLASS + NEW_INTENT)
      .replace(ON_CREATE, () => CODE + ON_CREATE);
    return activity;
  });
