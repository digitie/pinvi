import { mapControl, mapSelected } from './mapControl';
import { usePalette } from '../lib/theme';
import { useState } from 'react';
import { colors } from '@pinvi/design-tokens';
import { Image, Text, View } from 'react-native';
import type { WeatherConditionKind } from '@pinvi/domain';
import { FUEL_CHIP_WIDTH, mapPinSize, type FuelPin } from './mapPinLayout';
import { MarkerIcon } from './MarkerIcon';
import { WeatherIcon } from './WeatherIcon';

const LABEL_MAX_WIDTH = 120;

export interface MapPinWeather {
  condition: WeatherConditionKind;
  night: boolean;
}

/**
 * 작은 원 마커 + (있으면) 원 안 아이콘·선택 시 강조하는 이름 라벨·이름 옆 현재 날씨 — 웹 여행 지도(#755) 대응.
 * 라벨은 원 아래에 붙는다. 원 중심을 좌표에 맞추는 자리는 `mapPinPlacement`가 정한다. 날씨를 모르면
 * 날씨 아이콘을 그리지 않는다.
 */
export function MapPin({
  groupCount,
  fuel,
  ordinal,
  labelColor,
  color,
  label,
  selected,
  compact = false,
  icon,
  weather,
}: {
  groupCount?: number;
  fuel?: FuelPin;
  ordinal?: number;
  labelColor?: string;
  color: string;
  label?: string;
  selected?: boolean;
  compact?: boolean;
  icon?: string;
  weather?: MapPinWeather | null;
}) {
  const palette = usePalette();
  if (groupCount !== undefined)
    return (
      <View
        aria-hidden
        style={mapControl}
        className="items-center justify-center rounded-full border-2 border-canvas bg-pv-map-selected shadow-sm"
      >
        <Text
          adjustsFontSizeToFit
          numberOfLines={1}
          className="px-1 font-pinvi-bold text-base text-canvas"
        >
          {groupCount}
        </Text>
      </View>
    );
  if (fuel) return <FuelMarker fuel={fuel} color={color} selected={selected} />;
  const size = mapPinSize({ compact, selected, icon, ordinal });
  // 접근성 이름은 바깥 마커가 읽는다. 순번·이름·날씨를 따로 다시 읽지 않는다.
  const circle = (
    <View
      aria-hidden
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        borderWidth: selected ? 3 : 2,
        borderColor: colors.canvas,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {ordinal ? (
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          className="text-sm font-pinvi-bold"
          style={{ color: labelColor ?? colors['on-primary'] }}
        >
          {ordinal}
        </Text>
      ) : icon && !compact ? (
        <MarkerIcon icon={icon} size={Math.round(size * 0.6)} color={colors['on-primary']} />
      ) : null}
    </View>
  );
  // 이름 핀은 원 위에 여백을 넣으면 좌표가 어긋난다. 아래쪽으로만 터치 영역을 늘린다.
  if (!label)
    return (
      <View
        aria-hidden
        style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
      >
        {circle}
      </View>
    );
  return (
    <View aria-hidden style={{ minWidth: 48, minHeight: 48, alignItems: 'center' }}>
      {circle}
      <View
        className={selected ? 'rounded-full px-2 py-1 ' + mapSelected : undefined}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
      >
        <Text
          numberOfLines={1}
          className={selected ? 'text-canvas' : 'text-ink'}
          style={{
            lineHeight: 16,
            maxWidth: LABEL_MAX_WIDTH,
            fontSize: 11,
            fontWeight: selected ? '700' : '600',
            textShadowColor: selected ? 'transparent' : palette.canvas,
            textShadowRadius: selected ? 0 : 3,
            textShadowOffset: { width: 0, height: 0 },
          }}
        >
          {label}
        </Text>
        {weather ? (
          // 아이콘은 halo를 못 두르므로 흰 바탕 원 위에 그린다.
          <View
            testID="map-pin-weather"
            style={{ borderRadius: 8, backgroundColor: colors.canvas, padding: 1 }}
          >
            <WeatherIcon
              lightSurface
              condition={weather.condition}
              night={weather.night}
              size={12}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

function FuelMarker({
  fuel,
  color,
  selected,
}: {
  fuel: FuelPin;
  color: string;
  selected?: boolean;
}) {
  const logo = fuel.brand?.logo ?? undefined;
  const uri = logo ? fuelLogos[logo] : undefined;
  const [failed, setFailed] = useState<string>();
  return (
    <View
      aria-hidden
      testID="fuel-station-marker"
      style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 4 }}
    >
      <View
        style={{
          width: FUEL_CHIP_WIDTH,
          height: 42,
          borderRadius: 4,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.canvas,
          borderWidth: 1,
          borderColor: colors.hairline,
          boxShadow: '0 1px 4px rgba(0,0,0,0.22)',
          ...(selected ? { outlineWidth: 2, outlineColor: colors.primary, outlineOffset: 2 } : {}),
        }}
      >
        {uri && failed !== logo ? (
          <Image
            testID="fuel-brand-icon"
            source={{ uri }}
            resizeMode="contain"
            fadeDuration={0}
            style={{ width: 60, height: 36 }}
            onError={() => setFailed(logo)}
          />
        ) : (
          <MarkerIcon icon="fuel" size={27} color={colors.body} />
        )}
      </View>
      {fuel.priceLines.length > 0 && (
        <View
          testID="fuel-station-marker-price"
          style={{
            minWidth: 58,
            paddingVertical: 3,
            paddingHorizontal: 6,
            borderWidth: 1,
            borderColor: color,
            borderRadius: 6,
            backgroundColor: 'rgba(255,255,255,0.96)',
            boxShadow: '0 1px 4px rgba(0,0,0,0.22)',
          }}
        >
          <Text
            allowFontScaling={false}
            style={{
              color: colors.ink,
              fontSize: 12,
              fontWeight: '700',
              lineHeight: 14,
              includeFontPadding: false,
              fontVariant: ['tabular-nums'],
            }}
          >
            {fuel.priceLines.join('\n')}
          </Text>
        </View>
      )}
    </View>
  );
}

// 오피넷 상표 식별용. 웹 public/fuel-brands의 원본 픽셀을 그대로 담은 PNG.
// 네이티브 GIF 코덱·외부 통신 없이 표시한다. 상표 및 이미지 권리는 각 권리자에게 있다.
const fuelLogos: Readonly<Record<string, string>> = {
  'e1.gif':
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABQAAAAQCAIAAACZeshMAAAACXBIWXMAAAPoAAAD6AG1e1JrAAABvElEQVQoz2P4TwFg+PPqztctzV/WVcBQOQ4El6oAqv/z6i5I8+e1ZW9L5d5VyoNQlfy7cum3RcIoqFgMKlsp/7ZYFCwi93XfJJDmd2WSbxIZ3qSAURLDu1KpjxM9P0z0gKCPQLLdHCL7OonhQ5ctUPZtJueHDkuw5ioFkFw6CL2OZ/i8IAXNY79fXHuTzPA6luFdndavx+d/vbrzrk79Q7sZNs3zEiB6vh+Z83VLy9cd7Z9XZL9JYfq8PPfn/ZO/nl789eTC+1rVDx3m+DR/mh74rlodaMmbVIY3GczfDs38eX3P7xfXgehdnRoBzUDwD4ze12uAnB3H8LHf5c+r279f3XoPdDZ+zV831nyaE/tpbsybLPY3aQyvExk+9Dn/fnT216Oz72pVCGj+siL3wwSvj1N9PvY7QTR/nOD66/mVX88uv6vF6uw4hs+L0tBD++UNUDwlMHyc5Pn7zT0gAnrkQwcktMulEZqTGd436X/dXA9E32Do88JEYJiBpOo0vm6oAqK3hWLQqPo0LwYYHm/SGUEog/F1CihKUVACA0IqDowSGL5sqoOl7Z19X7c0kYB290HTNkW5ihLNANjYqUE+OA4FAAAAAElFTkSuQmCC',
  'gs.gif':
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADYAAAAQCAIAAADS0huhAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAE10lEQVRIx8WWa0yTVxzGj84lW7YlZltitpDobh+2JWiyD0t2MTMacUSj2eaWbWZxcSLGgY4MmRFshAzFgAOGUFeCaMXeuBZooVzK1XCphdoL1lbu1q3lUi59e3nbvnte3tqQwhcTgyd/mnP+53DO7zzPOaclNE0HlorfR3kHstyVO6mrH7r+jqZK93nacwLzjsCygjGBtS3AI8xSCcwO+Kqj3BeJN5t4rkQhXOdfWEzYQGW+5+vmc2PoPrH/Xhuz5oWwqLMDtIAgfNL3vde2AJRKJ9SlN8FH/f7SwlHiLvjaLThC5eyBqGvMBzoC76CfX703MKNj/LPBhXHaWOYpi6V4z1NJBIjQci6WIPx61copHC6f1x+MSProwNNEpO7nerRxq3Ta25jGBIa/iw1RHGMzRPQX9jx8PbmV/KJA/CQycskUhfWVkypyvOGDjC6zneKSanW7rLwSIZGWT01N1yuUSD4YHi4pKS0rEyGDOiodnV3hyVta1P39mhDijC6VYTwRy8/QgRsPmUwLk290S0fcD1bwg4/EiIHyg9AAmk28DiSLe9nk7sI7SKKr1jTFDa6qrrklkmRdyubx0l0u19k0Hmjq6hQJib8hr9Fo+XwBerGB8Px5eQVck0Wcs1XaXEx4xyi5vf9GFRnWX9ZvElg/kj36rGkeccHoWvSFDEXluVNN5JDcMu1ezn3w+l2yXQhQrhk+AIODOhAciz8xNjaOJhChq0LZkJ6RqTcYevv6UYGi8tr68FQYjGQIMeDq1v3HYN9+hjE6qB1CM0nuJFnad0vMn4iHgXig2S4ddRdbqQLzLBVgV9VMzJNvKj8v0qKeoRo5XDyYVmcdnnb3jc+xvseI3+Z1hCV0Op2wWCSWwE1uyYqKKlRAlnM5F3LCaAh59Z/ixsYm9Oru6rEfjBHevHWlkG+xWFkV8Q9Yb2Ni07rzt8H3YvYdqAjEV4vMe2snTbM0t1iZzaGenkOFRXmMeKLSDDnJzlsFXRNoWpye7wUDbGafjMtQFAUCaMaZC/tw7Pz+QDAYhJagBA0ycBZwGAxWHMTQCamqQRdp1Z1ip7YHWQEwNSTk9ZAMzYY8/fHmR7iwYfHBB0rWaK9/3a+NGD8x50WzbcQJIPiLPDdSa1tAZltOb/h/ceZw4OAmmE6fPrOwuIgkfAcE/IV+EAw0q99ogfbYTV0iu10vc0bu+KLEAq8Bpxqllg+FxR+3d6ocoXcxq20MygEUKkJO1JvvT8NubBK3mz2UMWLcbm4wzAJWdY0cKsJ0ztAIFIPBiA0AGjspvS4Mh0QiI3p79/6Kl3P644cXu/EuRj57HkrnnCq0Gt8pLyWyG8u7MltHuUcHVwdHGXpX6e2bU1rBjTgiNoWvC04bFobFuNr4BCKMjljIaBpSNjRCXdwtk2mIC6PRhE/22wVCgvJb5Y6f1YcSelNPav76sadodxc/uoX/Wn0BkeWSa3+S/HMXhgZXGmFzetyP/eUKmqs+3VjetVRw4J7s6cafg5pMUu+KrYne33BgW81Xb1R8t14ahyCiZCLNYCP/3FaVnHkWhUUMGUpNpt4+ur36UyBurY/fUpe0sTaVhRP+AQm/bJPPPL3vtCf+GRH+MYaiHFOc7b+4pzklWpm2uT79LUXuwe4qydi9wLMrNE3/D1LibUQLDILTAAAAAElFTkSuQmCC',
  'hy.gif':
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADYAAAANCAYAAADi+J2zAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAFOklEQVRIx9VWe0yVZRz+KMcqW1tra05bW/WHc4g2pk5MOIDOrObIdClrIuYto5DCwjLifhFIMY+RcpGAssRzEAERuZ4TVwG5nBF3DgoJCOOiiFwOPL2/3+F8chS3/uXd3vN93/v93u99n9/veZ73SIEt0djZtBMHOlyxr90Ve9tcsadtF3a3uqBgOA/ztUlF3Tq8cNkBr2vXYLVuJWz/seYr9e3NzhgyDM05cWpqGtPTTx+jKz2b+tOaKf7xuInJqUffnbWQ6XZ8woBJw9Sc36Mu0Y9njRLSX/ZYmKHA0rLVWFu/gruNzgqxd88+MVnfNYhthy8hKrFcHuvpG8Eu7zT4KjW8YOT5Uo7ZvP8PvCu6e9A1FN/sNPtOfpkemZoW9A2O4uzFmziRUIZbd4aRkt2A6D+r+F3zrQH8drkOp3+v4PtMbSuSrtTBIyQb7oHXUN9yV+xnCN9HFWBs3ICE1FrEpFRDogVuj/ZiydWPIKU4wELlhFey18O6ykaAs8amRnt0jOnNNlTd0APLlaFwOZIqj7V1DuLFVeFQuCZytrd8fpFjDvpm4pB/Fl5dfxKW1iFQ5TTIc5LTddj6ZQpOigQdPZGPtPwmfg6NKRZgahEWW8JrHYnI5bV2fK0WidPCIzibgRTe6OArAaWkVtV349ipQhwKyDICo3ZOnw7pkh0ktaMAuAHPiuvi/HVYWWuNoDs+ZsDqmnrlTZtaV8893vx7By9wxahallZB6Bt4wO8b9f1Y9kE0lm35FUP3x2RgFBcRX8qbISpuO5yCCt0dpBc086ZzS/Xw/ikPXuE5+PG0BkvFNygJdE/7cPsuDXt9MnDQ7ypX0Vu8cw+cBeze5CicijwhqRRGcCojwOfSFHireC009/NlELrmu1yd5c5n4Rl6HZ5h15FToscbm5RMOxOwhTbHOdbUaDOSVTBvnFp2cRtT697IOM5cqOQxohElaWD4IQOialM8vadxoizRzT0oC17HcxBzqRqJaTpehxJEdKYYaXYlAirOC1AzVTN1AnjRHkcbfzYD9rJtJG98idMpLFJEMZDFDlF4f1bFCHyNoJKpEcWeWR5sprXO7mEUlHdg9OEE+odGWavdolN7IMYolmhO1Xw4None/hE2h04BkjQ1PDLGY5QceiZmUKwMrGOwB69FOENKtIeUNguYWoFFGR+iZaTLDBhR8ZNvLzPVaEOlNV0MdjYVCXhDe788j6hruSJEHiOjoKz7ndGynijjVNUfhE6oZWpbWKsuXqmcIDITh91JDGC/+BZVN15dy/MDftGyVsl42O7lRTPCIfnYQoqwN6+Y0J2yVT2nxvYcS3+U+RmNmai4VQB7/u0wFFXdZgrRBmgOATbM2HSsoBHpjJpXuNEgCJTPaSMwdU6j0E86r5OpaUVYTAlTnwBS/MZPkzm55MCrPo7DF8J55XOMfugsW+C/HhYBdrDwFVSMEzq74sh6s8ndx/r7P6740poIOLolsSuyeYgYMow3hfYWCEd0cEvmOFMrr/uX9UlGQRv9JjKXjWG7p4rHlMLiyRz8zmiwTxiER4hRz+SAZCapuY1YsyOeE0HOSZ1A8zk2bpjA5qSvIPnaGoH5C2Ah9kZtCb2pujRPnGNEPRItaUM2H8FxOm/ow8RxcjMSMYmerhRLmnm85YmzjLTXLgDXt/axZcepangO0ZvoRvQqqelkCtPBTHOy/jaaDsmCdFgrWET6pPWJMVJ0ZaoRlADEwExVU76DHTf8MDFtmJ9/qQIK47Au7gA2JnrIfUOCB+ySPkNub+W8/a/4H7bs9C2HfQC9AAAAAElFTkSuQmCC',
  'nc.gif':
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABIAAAAQCAIAAACUZLgLAAAACXBIWXMAAAPoAAAD6AG1e1JrAAABYklEQVQoz72SsYrCQBCGg4ggWFhbWQiKD2BrYWFhaSX4AD6ATbC1s7Kw8hFsRIsYxU4rETsRhBQ2YqFyd15iNpOdm0lOL+G6E24Y5N+ZfLv/DCr4p1BewlwpXfql9COowxHGHgmuCwA/x18RwuR6jaUSNpsOoiMlqiod3cuFtAPART8dJ4wNh6golO5qJeicz7M+HGzva7AsoCsQhec8gE2nPobpNPmQtRppOJ/5ik7nu1Uug2HQFgKzPTHK8RhbLcaovlxyJZPBapVFsShDK9F1rjYaGI9jMomFAkYi7KZeZ/50upPbzUYYhr+VBzaZUFvO5/h8NpFgt5UKaceyPr3BeFQhApim8a39PjUwlWIsFqMduL0e76bdht0Oo1HMZiFkcjTi11T1g/Ri4T8objeL9pbLPceW3a4dxOzjEXRd7Pfvpkl+YDYDTbOu1zfEu2mShsFAbLfUutv2y//Jf8K+AFbF5yOkaqJ1AAAAAElFTkSuQmCC',
  'nho.gif':
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADYAAAAQCAYAAABdsIz2AAAACXBIWXMAAAPoAAAD6AG1e1JrAAAC6UlEQVRIx+1WS09TURA+/8C9iT/BlYkrFy7ElRr3AiYYxBCDTyIqURfowoCiJj4S0RBiYioFKrWA0FKIPAqhthRLgUJtKZSHtEgpLW3peGYO9wptb7toYlx0kknvnDkz5/vuzJlbxvKSl7z8EylW2+HIWzNc1U6BPxSFZD+uHX9vgYJGK8wHIuQvbXNQjHVxA9LlbJtYkXPuJBKQ6fyWZQswUy2wzjJg3RVwZqIJvGG/HOMKrQIbrQfV0hit1bl7yfZHQ5CZ2bUuYEWtQu8bwRMI7wsgMsXCrx5fFkAvfCYbCaRLeePLtMh3uQO2onFFAGWOZmCqE8C0RXDU2kCAmaqA7IkNL8U1L5lpTynuReHk0Z7f8mchdlsvQJTrxG91L3jXI3IQPV/UykSIGAeMdt9s+uQPDS6Rq7JHkZgp4BKkDJWwGf97nnbVJq/jWe0r42RXTGvEHr7OPp3cV9WMxB50z8Kxd98FIL5m8wVBrpgCsdMfbIAkavRzsqJ94MWIyHPdAOHYDoEYW3eT2oM+ylto/0iAGxdMqQD7qsln+e0B/ZojN2J1/W6x8ZlJgLr5FZy/tmA9HFMkllU5MUx52PZKVAG1q5zWDppfkz0QmE0BKPmwWkb/VG7E8G2jiW+Y1Q4KYHcNYF7YkNs0mditjhnQ2ldSFAeNRCwS34HJTR+BxDbrD8zQOTgkEDANj2QZqCHfcGAu94pJxFA2t/m9eDIkwFXpFSumd66lTU65stwx6e7QRNwjzhAfSK1naYCE49sg3blkYsFYOAsx3nLSHdu7TOSeDu1rrRbbLrFdopof6aciVpJiKjozTkUiheQGH0HT4gg8/slbV3uegNM03DMVyx1qkafnCtklkyq449SRYmxKbvxGYdXeDHtTnBHelpc0vBXuGWmPXKH6YbKVpuLzbx7yH3o5CrG48ncsmogTQKYrAaY+JSplrBKTcFdwgOA3jkhLLdxRCqy9kOs5oTwm/48kL/+Z/AG/WEQHGwIh2AAAAABJRU5ErkJggg==',
  'rto.gif':
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADYAAAAQCAYAAABdsIz2AAAACXBIWXMAAAPoAAAD6AG1e1JrAAADfElEQVRIx+1WS0hUYRQe2rYLWkSrgqBFizZtKoJoFbSYmMRehlgRRonZi+yBaYlRIdHDEiLEwhApyh4giZkVWUiiFSaIZaaJ5SPTTKqv8/3nzMy9MwoZbSYaONx7/3PP/3/f+c45dwKB/78E/6G7Fag4BByYB2yZAmwOjG/NVUgcUjUXFfSa37DntxODGB6UKOAkszCBZM+zd73xToQYvo/BxVcXA1+H3DpunQD63+t9fxfc8418oPKYVoQpjm8jwKv7QEsd0PZU7mvc1YftbaPEHnHvxOH++QPOLxjiSfW2AxsFbEhsk9gGI0FS68TSzZc+AbELqUDOAqBgGXAq5A7BtmnuHXdw7kL18Z2M6cCVnZF49HUCZ1YDB+frvseXiz/LxUVIMYZn8Npw00+aSUuTuJ62cYhdz1Xgp8UeidWKZRiZCrEisUK7D/mJuYxvneo2xtBH7cuBD8DeOcC+ubpWmgnkLVKCO2YoyFiAJLRe9hUsvnUqJaTdfXEacHat31+2S5MvvnhizCSd9aYWiZSZQvV2bfIoF6sYM7x7lmb9UrqCsOyi9TFQdU5VKVwpiq5SVUq2A4M9cBnPX+ri3OCiskUpkdJyieG+jOUZ75p1/VOHvschR1XJgdUi1RclxrIJGZkqUyxbLGhrxaZmhafPYoYHHl4G7p1XhWgESuXqSoGTK/xGksw+AdHPxEjPuSQ8u6ax4Z6Tc9w7BM0E8T32IZPA84YHgPL9miQOv+7XHmIsm2RTg4Qy7d7bY0nWf+EeExBxE5VZpRrMOk0Oc74X1QqMatGYXYJmL5IES5Nlyn25B0lz2HDQ8DnV1jkHuC97tKMJaG/QRDCOw4vPpqiCYlkQeI6BD8ZMxZARK7BSpcI2/SJ7cFAQNAFQFfaaZNX5SEJ6w/lobHbJti+eKjCJ0rO+9bFR7UsqRAG6WqL9xjKksVTD91Ke0WDKHjLgtQY+GGMsx7tGUEonrk+PLtGD2ewsDTZ17xsFcXWPDhgOKY56JlJU9MWzDNlDI4P+dZYaB0+4/zpfTu776UoiZNOv1gZIgT1XGikSzpwJfO6NJ0ZgLDeC4DBgHxkIZtk1OsnTT9WelCPuexSjVsQ3OgzvdXLEWO+UN2g9VegZHNmmVNbsSHlNuI8cPu7HMvxp+BNwf+UfiGQShxcDKYGokRDL6Utf4vw//Fd/vwALCML/W4QvgwAAAABJRU5ErkJggg==',
  'rtx.gif':
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADYAAAAQCAYAAABdsIz2AAAACXBIWXMAAAPoAAAD6AG1e1JrAAACtklEQVRIx+2VS0iUURTHP4hoFUFFJIkugkCEEMWBgqCFbQTJrDaCtQiKIQPBgtAWSQ/KCkkhQgoz6bFIeopEZobh+MzKFynR5DvHzBzNmUp+3fNdnfFzfExBtJkDf7jz3Xve5/zHMEISkpD8F6GpFdJzYE867D5sxcET0N6Fe/IH0bfaSXvSRf+YF4t+RQ1knoW9RyA1A5rbWNDX90m4dF2/22XXEB/Khu9N+UtI2A+uEfjQrc/1b/mzpKobYXkUGOEKkfNAfQ+30dP2CSO7FsP+FONUDW1DE6Yjss5P64b7bdwrZ8GkJEjzXQQs26Qxo1tUqm3m5OvfrZ3w3KHPhXeDS4xJD4yNQ3SiVswvBmdvIBIPqPv18Oo1LrcXW2kXRkaVmdxAZp66WwURW6CsEnoHYfirDs7jxfSh4PN59bb2lXEaPg/DNzeMjpkdZnU8rIzB1Lt4Tb9Tk0JVnSXpxZPangprbApxPFoXiWPtRtiwDcK2BkKMSlWdPT7DZ+63YCTcID7sKM74fSqZUetoPqzwBypQ/szvaZna3tCXgCA5fkHfNbzTRf6rxGQXpFNRO/yJ2VIgLhlid1ohHaustQZ+7BxXViRhxF7GyHpBh2vCeu9ohpRDkGzXUPtnfpe9WiqxxhYouOlPTPk2z3ceB79j/PwFMUl63vOKoLsf+gb1SM1ABSHjZd5J9YRgZDSV3smSBj2W2dXkOvqo73fzfsSzMHGoPTGDFKKaPYpSCJmgmVHMLfTvmEDO0oxBl1/H4108UWEb06CFAJaAdFclLfr2Z05NKLNQ0DQUBHlEBpJHyQMredS9gakpndRcnc1JQYxm50e90GJAOjIf5E5oWTHe3GpJp+RvIKK4xfxLaB4YZ1HSkukQmpcxF8juKXb2vSmrshTPLIgQSvIsnenxDklIQvLv5TekK1KXrj2LqAAAAABJRU5ErkJggg==',
  'sk.gif':
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACIAAAAQCAIAAAD8lzozAAAACXBIWXMAAAPoAAAD6AG1e1JrAAADBElEQVQ4y7WTa0gUURTHT1SQGBRFkNi3IoSwFz3IQNRSRENRIdFetpv4SIpe1oqlYmCmkFmkaSIValqWgkjaB3uAZfnWdNNax1W3dPY1zs6dO86ru7JBH5bAssv9cM7hzP3xP+c/oLo7uObC7DFPsa9ZXaQDbqtSd6M9AOz+IJRFKNx/w8jjvUwM4Hu7rAmJo+CB6lr+C0YxG2ejQWw6NROW8QXgKwD/8t3iY1SHjU30wAVezNmkcdg/BksnPH3pUI1dVyh09CweRpbYM14OLeCn6QbwsWp09qtFwwD6+UvBdr7NsBgYVWWPApcC9MHAydUhJP2+Nez7tiiLNtOizTZHRtsPb+AK/WUz9a8YsbNOxSaRYkmMqptHAYQmndh4QGyIxUXeTCjY9sDcq+KFYRSM/9CE27rJoDjdDjYOiNFZ7XKhLl1V5IUNzXoig3iJOIpvaiMpBatQvdPBdITGACCOUvOCGq1+wCavEJry/sYCTO7dIQD2TpXj8TPFYlfwHEmF9h6hc7APwJaa/asTzbUUuKRPDvIlsaooSPq34vsq1WERP9bJZqNr2h+eqCwtDbTwFRpcc17sfC5+qAXbueufCeZ2pev/nzBRsIaOSjaCF5N5040HaQPKC8APEhxXNqPiKC5rpzjWiXL3SVS3PPONvOjQLJOMvSrP2EOACQfSz2VudQ5t2vcQUfANgKgh6cRyH7LwcVjlVr7QeoevTCQBEwTcrXD8KE02DfOlR5wqbSa+PNFxeq0rfpyGay/LU8O4/prLAuIIRdZg8vZzYmAjHZlMNmSOSXLDsU2h/CAuP5gvDBUaclBJvMJMo9uRqDh67nW5YqFQabzCmlFBsDjYqvwY4XL98MMUYEuq2JKH5HMjrJ9av5cEI2Q373uFrqEBAOaim7lJhg5cfUnBHLp/hMvZrdCUYp3EL7LIJU+jG4Fif7Okf+MS0N/i0G0BOiqF2GwMlkys3CSz3LzT1kkmmgQzhxKcyPYu9+4REF9xkn+UKpn0v5f50jjJ8On3Cio7/hM+BWIaR0crPAAAAABJRU5ErkJggg==',
  'sk_gas.gif':
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAB0AAAARCAIAAACuMzAjAAAACXBIWXMAAAPoAAAD6AG1e1JrAAACw0lEQVQ4y62Ta0gUURTHT4SQGBhBoNi3gvxiD4hiFaQwQkQ0FYygSNxErVDsIawomQpRSlpGhh+sMBNMQ2FbND8IBUbl+sBnbq7jbq22s4+Znd11ZufeO93RDTIWLfNwGc65DL97zvmfA0ooE9uvey5EyGMGZbMGIW/RcA93ArhEkJrTiG/ruHhhlM8C8fFRV06eCcL9HX1bwyUOiycTZP0le0rZF4CvAMu977eAq3jdQl64WBvNF+cvQMI8bLdGxLHJuZyuTvo48h9cjISiaK8WxFelZoh15eq4ioZpgJmVw8Dh5QHzpriKIpwHXyGwp05+23WahosHUxYPZTi15U5tpSM9k8ve66tLxA7mn7nyUIci2mRGoL7/pcEEIOl1ck+S3H1WbIjhk8F9DAL9DzfgElFcpyhxYJjW7tMdEc4BnT9BGyZ1lCoEb9AH18UyqjjVfVk/QEMGIv1d6mCxablmANnErKTc44oHoWCHpL/zV7rx1Y+mAITGNm9rJ3FyRAzQUBockYYmxgDclyt//ekP9NWqK+P3EuuEYpvGKED4JYxRUGkPS0TvagmEEHCX1ExS7oOnwU2z2hjYzWYUWCCaL78XYlKMb/DrKlShQaMGVH8GsepgEJcNXTuAatOCj1Au/f6IS6U5zgHQfGloDYulKi1A5Dplkpar6HMXqtEgQz1BCN1OlI3dqF2HWkvI77rJswxtpS0mXuXCPja9gHbZkZUfIl8KxZhUJBDbDLmbhJZMaPId6ayiOHpQSxF2WFSu0NQmND2nngWivkcdp84s7e+HUck4NQ7A3/izFai/Gd3Plt8+UUHVGsLOyR4n8boV96LC2ZHgJIJL5bIZhXQY5mGbded+LPhW5mEPsrHUsafmqG8MGtfkaxknTmswu1saZDej3kbyrBi9uKmeliv4U+d6e7GxEfrGFJUer+3SavgTTuHq7fxDnDYAAAAASUVORK5CYII=',
  'soil.gif':
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAQCAIAAADfzGvmAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAFUklEQVRIx62Va1CUVRjHXxzHZmr84Ez0yS+N0wemywzQTJbZ0IgzWFo6QRQOcVGiASwMiWQqIqyUS46YwnAbxyIUAU1AaUE07gwXWQREbi5iCCzLvrvLZd/r0/+87644MPUh23nm7HnPnj3nd57//zwvRyS4QyLiiZZYSA6iccvUeX6ykT0qIi05VUEglVSZ0LKOSoqs6n0iBaGQJJKkEGb89w/nRkHL/zVay981qHQHwZt+rj6/q78lg4R7Gui8i1UWSFZ1LHWZRtJCccdjAek0Cim3WquSmsqiabaQbLm9V3cZzvpYb6djnJQuWmx1znVqcPMAkgQtQ/SQRj/V//Dh3CcjbNlVGdJcEazMZS52R45e2SaNxIDMOZw50fwRfgKuON1EZGZ/UV0gmkBa5rRBt4KPBQQ5LCwWLw41BvffCCJ71lTdTkYjnuB7Dg0YQoz1O29U74Z8kJLNh8M097gzJCyf6p8+qyiVVR29z0GI3supfPsxEguHusJGbkYhQ5bWGGDZxpJ5ezZPZQ4ymKlthsY0J2nrawbXQ5KVFfspK5/+jRU5lmWRtCuCY3HyfJuxNLIz5/Wl2a8Qtzv3KbYcyISECWLp9amcQ5UHgk/sf/uHmD3ZCfEl6UXtlS2mXsl9brhbXwjhJLpmGjjVXnWsrgTtZVPnnJtoymGvudON6DdPYAQt+tdHe+46zCIW0ID0lHNQYeF+btdZf8hElDU3+S1v+kmdr8X48ZpUjyAvLvT5NYEve4RuYf03N3KbPWPzM+b0U2MV0MgKUIbJubc8HdPYHETAJi7Ee2tWXL/TiolJdcVcuC/G38pMwOPeojSss+5db6CrenZFWbcBPDSOeyTcPz5YsQPmpdmTsq0UzjXONGyIfomL8Nrw43sJfRfLbWNnhtpTGs9hrUHBsuwMbTnwfXAujRGH+76af/BoZzXatXHbQIC8Aj1j6Bp34A38GvjLd5j/6e/ZmPx0tH9WU7nTJSpqCcmKDCCL6Gwg4Tf9csHFC/fPAMhwr5772If7fOuaZP/dF74pfdBhJ9feK2yI8Wbn2JP7X8N8z4QAw6IJ43/SzMYv9jwR5fdMmN9V21iuuWNdYsAKoPVx24EOIKi2qAqgARZnvleFq470sGvlSHRa0+zWQl5onaXpmJIM/dAI/Pm5L4MDC1KqrYNY0STY4Crf5LBnY9/51dSIwHEhrm9O9DDzEk2T8kpKxFMJOyBc3mgTgNYe3P4QKKo6C5MxktJdsaCfS9FsJGpAPVXxI+UhYMKdN3Z/1tZ3dMKCeqNgKjT2ORKJczOsEG+ogEMjz/3kAA0gYK/TvbUAYnM0oAlWBRiQ35FPGIQbiGUowutRIIwAyOlKtah/QTJFVSelBw3m4WKEla93FRt2a1xvJeQcroQtIB9ExN4d6gzipn282zKGvS/N9CGFHlFbIRNY2T0iBzKqZwW/MqDDjHgZKMILQKdGrq8qjJJeZ1l5BJlWiNFXrOSIzUuDJXG+DlqCdeLHy3VXwRZGYeLRVZCVF1LDAYTAliXjtz6szkY6oTgu2pxmapdkBSnslpWnAwiC7iz8OqmyQI/EC6eLjQ0ce1kyoHkttCrMXvVU1lOj315oBNWgBa4bllgfumV/epKd/QVmXC7Qf5hHkRJWHUK3sPsV4o3tkbDmebz+CCqzihCwKSj7MB7hTn1lKO6qEYjNnlCZg8MhDUyOVmEhKQozAS+KFb0tKDkvxr6PlIADosA3OIdVE0W/qiy0a4L2rrRU1GqIKPgexQYtaqPuJ70SoqKebLqEYojHtpEe9GG+fGMtspLXeqWwux5xzTTwN+bz7IXyhvr6AAAAAElFTkSuQmCC',
};
