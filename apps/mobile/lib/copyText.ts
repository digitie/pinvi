/** 글을 복사한다. 복사하지 못하면 거짓이다. */
export async function copyText(text: string) {
  try {
    const clipboard = await import('expo-clipboard');
    return await clipboard.setStringAsync(text);
  } catch {
    return false;
  }
}
