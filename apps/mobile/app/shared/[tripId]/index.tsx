import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { PublicScreen } from '../../../components/PublicScreen';
import { Body, Button, Heading } from '../../../components/ui';

export default function SharedResumeScreen() {
  const router = useRouter();
  return (
    <PublicScreen plain>
      <View className="mt-24 gap-5 border-t-2 border-ink pt-6">
        <Heading>공유 화면으로 돌아가 주세요</Heading>
        <Body className="text-base">
          공유 링크를 연 원래 화면으로 돌아가거나, 받은 공유 링크를 다시 열어 주세요.
        </Body>
        <Button className="self-start" label="내 여행" onPress={() => router.dismissTo('/trips')} />
      </View>
    </PublicScreen>
  );
}
