# Aft, a imagem oficial, montada pelo fluxo docker.yml a partir do pacote do PyPI.
#
#   docker run --rm -it ghcr.io/estevam5s/aft repl
#   docker run --rm -v "$PWD:/app" ghcr.io/estevam5s/aft run main.aft
FROM python:3.13-slim AS construcao
ARG VERSAO
RUN pip install --no-cache-dir --prefix=/instalado "aft-language==${VERSAO}"

FROM python:3.13-slim
ARG VERSAO
LABEL org.opencontainers.image.title="Aft" \
      org.opencontainers.image.description="Linguagem de programação com vocabulário próprio" \
      org.opencontainers.image.version="${VERSAO}" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.documentation="https://aft-lang.com.br/docs" \
      org.opencontainers.image.source="https://github.com/estevam5s/aft-language"
# a saída aparece na hora no 'docker logs', e o usuário comum não grava .pyc
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
COPY --from=construcao /instalado /usr/local
RUN useradd --create-home --shell /bin/bash forge
USER forge
WORKDIR /app
ENTRYPOINT ["aft"]
CMD ["repl"]
