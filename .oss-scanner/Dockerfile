# Image for Anthropic's OSS Scanner (github.com/anthropics/oss-scanner).
# It installs the workspace, builds the extension and the mobile web bundle,
# and runs the Vitest suite. The native iOS and Android projects are not built.
FROM node:22-bookworm@sha256:9e8b1147e80ab337b0f2f41bfac690fea276ca07260da6131096cee403152d63

ENV CI=true \
    NODE_OPTIONS=--max-old-space-size=8192

RUN apt-get update && apt-get install -y --no-install-recommends zip \
    && rm -rf /var/lib/apt/lists/* \
    && corepack enable

COPY . /src
WORKDIR /src

RUN git config --global --add safe.directory /src \
    && pnpm install --frozen-lockfile

RUN pnpm wxt:build && pnpm mobile:build

# The tests stub the network, so they run offline. A failing test does not
# fail the image.
RUN pnpm vitest run || echo "WARNING: vitest reported failures"

CMD ["bash"]
