"""새 디렉터리에 검증한 한국민족문화대백과사전 두 원본을 함께 게시한다."""

import argparse
import asyncio
from pathlib import Path
from tempfile import TemporaryDirectory

from enckc import ReferenceIndex, download_reference_csvs


def publish(target: Path) -> None:
    if target.exists():
        raise FileExistsError(target)
    articles, media = asyncio.run(download_reference_csvs())
    index = ReferenceIndex.from_csv(articles, media)
    with TemporaryDirectory(dir=target.parent) as tmp:
        directory = Path(tmp)
        (directory / "3059498.csv").write_bytes(articles)
        (directory / "3059514.csv").write_bytes(media)
        directory.rename(target)
    print(index.article_count, index.media_count)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", type=Path)
    publish(parser.parse_args().target)
