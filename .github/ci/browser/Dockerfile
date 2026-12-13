# 默认值保证独立解析合法；规范构建始终传入playwright-image.txt中的权威摘要。
ARG BASE_IMAGE=mcr.microsoft.com/playwright:v1.65.0-noble@sha256:bc4fbb329a25287ed23e9216c97063646abdd1bf2da669a9895fa3e2078b2302
FROM ${BASE_IMAGE}
ARG RECIPE_HASH
ARG PLAYWRIGHT_VERSION
LABEL cc.saop.e2e.recipe="${RECIPE_HASH}" \
      cc.saop.e2e.playwright="${PLAYWRIGHT_VERSION}" \
      cc.saop.font-source="google/fonts@5bb28733cec313b63fbd415b574b5ae35c8aa8b8"
COPY assets/NotoSans-VF.ttf assets/NotoSansSC-VF.ttf assets/NotoSans-OFL.txt assets/NotoSansSC-OFL.txt assets/NotoSans-METADATA.pb assets/NotoSansSC-METADATA.pb /usr/local/share/fonts/noto-test/
COPY SHA256SUMS /opt/noto-test/SHA256SUMS
COPY 99-test-noto.conf /etc/fonts/conf.d/99-test-noto.conf
WORKDIR /usr/local/share/fonts/noto-test
RUN sha256sum -c /opt/noto-test/SHA256SUMS && fc-cache -f
WORKDIR /
