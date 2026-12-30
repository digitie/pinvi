import { useCallback, useState } from 'react';
import {
  FlatList,
  Image,
  Linking,
  Pressable,
  Text,
  useWindowDimensions,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import {
  SOURCE_IMAGE_FIT,
  imageCredit,
  introductionNeedsCollapse,
  introductionThumbnail,
  introductionOverviewAttribution,
  moreImagesLabel,
  isIntroductionImageUrl,
  isKoglLicenseUrl,
  isUnverifiedIntroductionImageUrl,
  unverifiedImageCaption,
  unverifiedIntroductionThumbnail,
  visibleIntroductionImages,
  visibleUnverifiedImages,
} from '@pinvi/domain';
import type {
  SourceImage,
  SourceIntroduction as SourceIntroductionData,
  UnverifiedSourceImage,
} from '@pinvi/schemas';

const NO_FAILED: ReadonlySet<string> = new Set();

/** 원본 비율을 보존한 채 시트 폭을 쓴다. 가로 화면에서도 사진 아래 출처로 스크롤할 수 있게 높이를 제한한다. */
function SourcePhoto({
  uri,
  onError,
  testID,
}: {
  uri: string;
  onError: () => void;
  testID: string;
}) {
  const { height } = useWindowDimensions();
  return (
    <Image
      source={{ uri }}
      accessibilityIgnoresInvertColors
      accessible={false}
      resizeMode={SOURCE_IMAGE_FIT}
      onError={onError}
      style={{ width: '100%', aspectRatio: 4 / 3, maxHeight: Math.min(360, height * 0.32) }}
      testID={testID}
    />
  );
}

/** 마커를 선택한 시트에서 한 장만 미리 보인다. 소개를 열면 같은 출처 규칙으로 전체 갤러리를 그린다. */
export function PlacePhotoPreview({
  introduction,
  failedImageUrls,
  onImageError,
}: {
  introduction: SourceIntroductionData;
  failedImageUrls: ReadonlySet<string>;
  onImageError: (url: string) => void;
}) {
  const photo =
    introductionThumbnail(introduction, failedImageUrls) ??
    unverifiedIntroductionThumbnail(introduction, failedImageUrls);
  if (!photo) return null;
  const onError = () => onImageError(photo.image.url);
  return (
    <View className="mt-2">
      {'notice' in photo ? (
        <UnverifiedImage
          provider={introduction.provider}
          image={photo.image}
          width="100%"
          onError={onError}
        />
      ) : (
        <OriginalImage
          introduction={introduction}
          image={photo.image}
          width="100%"
          onError={onError}
        />
      )}
    </View>
  );
}

/**
 * 원본 이미지 1장 + 그 이미지의 출처·공공누리 표시 — 원본 URL 그대로 보이고 누르면 원본을 연다. 변경금지(제3·4유형)를
 * 지키려고 유형과 상관없이 모든 이미지를 크롭·오버레이·모서리 깎기 없이 원본 비율(`SOURCE_IMAGE_FIT` =
 * `resizeMode="contain"`, `@pinvi/domain` 공용 규칙 — ADR-080)로만 그린다. 출처는 이미지마다다(관광사진은
 * 촬영자까지 — ADR-085).
 */
function OriginalImage({
  introduction,
  image,
  width,
  onError,
}: {
  introduction: SourceIntroductionData;
  image: SourceImage;
  width: number | '100%';
  onError: () => void;
}) {
  const { provider } = introduction;
  // 공공누리 출처표시(ADR-085) — '저작물명'(작성자: …) · 출처: 기관, 누리집 링크. 보이는 이미지만 오므로 늘 있다.
  const credit = imageCredit(image, introduction);
  return (
    <View style={{ width }} className="gap-0.5" testID="place-sheet-introduction-figure">
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${image.alt} — 원본 이미지 열기`}
        accessibilityHint="브라우저에서 열립니다"
        onPress={() => {
          if (isIntroductionImageUrl(provider, image.url)) void Linking.openURL(image.url);
        }}
        className="border border-hairline bg-surface-soft p-1"
        testID="place-sheet-introduction-image-link"
      >
        <SourcePhoto uri={image.url} onError={onError} testID="place-sheet-introduction-image" />
      </Pressable>
      {credit?.work ? (
        <Text className="text-xs text-muted" testID="place-sheet-introduction-image-work">
          {credit.work}
        </Text>
      ) : null}
      {credit ? (
        <View className="flex-row flex-wrap items-center">
          <Text className="text-xs text-muted" testID="place-sheet-introduction-image-attribution">
            {`출처: ${credit.organization}, `}
          </Text>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`${credit.site.name} — 출처 누리집 열기`}
            accessibilityHint="브라우저에서 열립니다"
            onPress={() => void Linking.openURL(credit.site.url)}
            className="min-h-[48px] justify-center"
            testID="place-sheet-introduction-image-source-site"
          >
            <Text className="text-sm text-ink underline">{credit.site.name}</Text>
          </Pressable>
        </View>
      ) : null}
      {isKoglLicenseUrl(image.license_url) ? (
        <Pressable
          accessibilityRole="link"
          accessibilityHint="브라우저에서 열립니다"
          onPress={() => void Linking.openURL(image.license_url)}
          className="min-h-[48px] justify-center"
          testID="place-sheet-introduction-license"
        >
          <Text className="text-sm text-ink underline">{image.license_label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * 공공누리 유형 미확인 원본 이미지 1장(국가유산, 내부 테스트 단계) + 출처·"유형 확인 중" 안내. 조건을 모르므로
 * 크롭·오버레이 없이 원본 비율(`SOURCE_IMAGE_FIT`, ADR-080 "모든 표시 지점" 규칙)로만 그리고 캡션은
 * 이미지 밖에 둔다. 공공누리 링크는 없다.
 */
function UnverifiedImage({
  provider,
  image,
  width,
  onError,
}: {
  provider: string;
  image: UnverifiedSourceImage;
  width: number | '100%';
  onError: () => void;
}) {
  return (
    <View style={{ width }} className="gap-0.5" testID="place-sheet-introduction-unverified-figure">
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${image.alt} — 원본 이미지 열기`}
        accessibilityHint="브라우저에서 열립니다"
        onPress={() => {
          if (isUnverifiedIntroductionImageUrl(provider, image.url))
            void Linking.openURL(image.url);
        }}
        className="border border-hairline bg-surface-soft p-1"
        testID="place-sheet-introduction-unverified-image-link"
      >
        <SourcePhoto
          uri={image.url}
          onError={onError}
          testID="place-sheet-introduction-unverified-image"
        />
      </Pressable>
      <Text className="text-xs text-muted" testID="place-sheet-introduction-unverified-caption">
        {unverifiedImageCaption(image)}
      </Text>
    </View>
  );
}

/** 갤러리 항목 — 공공누리 유형 확인(`kogl`) 또는 미확인(`unverified`) 이미지. */
type GalleryItem =
  { kind: 'kogl'; image: SourceImage } | { kind: 'unverified'; image: UnverifiedSourceImage };

function imageKey(item: GalleryItem): string {
  return item.image.url;
}

/** 여러 장 — 화면 가까이 있는 사진만 그린다(가상화). 보이지 않는 사진까지 미리 받지 않는다. */
function Gallery({
  introduction,
  images,
  onImageError,
}: {
  introduction: SourceIntroductionData;
  images: GalleryItem[];
  onImageError: (url: string) => void;
}) {
  // 실제 시트 안쪽 폭과 한 페이지의 이동 거리를 맞춘다. 회전하면 이전 폭으로 계산한 위치를 버린다.
  const [width, setWidth] = useState(0);
  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<GalleryItem>) =>
      item.kind === 'kogl' ? (
        <OriginalImage
          introduction={introduction}
          image={item.image}
          width={width}
          onError={() => onImageError(item.image.url)}
        />
      ) : (
        <UnverifiedImage
          provider={introduction.provider}
          image={item.image}
          width={width}
          onError={() => onImageError(item.image.url)}
        />
      ),
    [introduction, onImageError, width],
  );
  return (
    <View onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
      {width > 0 ? (
        <FlatList
          key={width}
          horizontal
          pagingEnabled
          data={images}
          keyExtractor={imageKey}
          initialNumToRender={2}
          maxToRenderPerBatch={2}
          windowSize={3}
          getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
          accessibilityLabel={`사진 ${images.length}장`}
          testID="place-sheet-introduction-gallery"
          renderItem={renderItem}
        />
      ) : null}
      {images.length > 1 ? (
        <Text className="text-xs text-muted">사진 {images.length}장 · 옆으로 넘겨 보세요</Text>
      ) : null}
    </View>
  );
}

/** 소개문 — 텍스트로만 그리고, 길면 접어 두고 "더 보기"로 펼친다. */
function Overview({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const collapsible = introductionNeedsCollapse(text);
  return (
    <View>
      <Text
        className="text-sm text-body"
        numberOfLines={collapsible && !expanded ? 4 : undefined}
        testID="place-sheet-introduction-overview"
      >
        {text}
      </Text>
      {collapsible ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          onPress={() => setExpanded((value) => !value)}
          className="min-h-[48px] justify-center"
          testID="place-sheet-introduction-overview-toggle"
        >
          <Text className="text-sm font-semibold text-ink underline">
            {expanded ? '소개 접기' : '소개 더 보기'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * 출처 장소 소개: 원본 이미지(여러 장이면 가로 갤러리 — 이미지마다 그 출처·공공누리) · 소개문(길면 접기) · 소개문
 * 출처(+ 기준일, 소개문이 있을 때만 — ADR-085). 깨진 이미지 기록은 시트가 가진다(항목 존재와 내용을 같은 기준으로
 * 판정 — `introductionHasContent`).
 */
export function SourceIntroduction({
  introduction,
  failedImageUrls,
  onImageError,
}: {
  introduction: SourceIntroductionData;
  failedImageUrls: ReadonlySet<string>;
  onImageError: (url: string) => void;
}) {
  const { overview, provider } = introduction;
  // 공공누리 유형 미확인 이미지(국가유산, 내부 테스트 단계)는 확인된 이미지 뒤에 이어 그린다.
  const items: GalleryItem[] = [
    ...visibleIntroductionImages(introduction, failedImageUrls).map((image): GalleryItem => ({
      kind: 'kogl',
      image,
    })),
    ...visibleUnverifiedImages(introduction, failedImageUrls).map((image): GalleryItem => ({
      kind: 'unverified',
      image,
    })),
  ];
  if (!overview && items.length === 0) return null;
  // 레이아웃은 처음 받은(허용된) 장수로 정한다 — 갤러리에서 한 장이 깨져 1장이 남아도 틀이 바뀌지 않게.
  const gallery =
    visibleIntroductionImages(introduction, NO_FAILED).length +
      visibleUnverifiedImages(introduction, NO_FAILED).length >
    1;
  const single = !gallery ? items[0] : undefined;
  const overviewAttribution = introductionOverviewAttribution(introduction);
  // 10장 상한으로 싣지 못한 사진(ADR-085) — 잘린 줄 모르지 않게 알린다.
  const more = items.length > 0 ? moreImagesLabel(introduction) : null;
  return (
    <View className="gap-2" testID="place-sheet-introduction">
      {single?.kind === 'kogl' ? (
        <OriginalImage
          introduction={introduction}
          image={single.image}
          width="100%"
          onError={() => onImageError(single.image.url)}
        />
      ) : null}
      {single?.kind === 'unverified' ? (
        <UnverifiedImage
          provider={provider}
          image={single.image}
          width="100%"
          onError={() => onImageError(single.image.url)}
        />
      ) : null}
      {gallery && items.length > 0 ? (
        <Gallery introduction={introduction} images={items} onImageError={onImageError} />
      ) : null}
      {more ? (
        <Text className="text-xs text-muted" testID="place-sheet-introduction-more-images">
          {more}
        </Text>
      ) : null}
      {overview ? <Overview text={overview} /> : null}
      {overviewAttribution ? (
        <Text className="text-xs text-muted" testID="place-sheet-introduction-attribution">
          {overviewAttribution}
        </Text>
      ) : null}
    </View>
  );
}
