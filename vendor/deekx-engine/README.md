# Deekx Engine

**Deekx** uzak destek istemcisinin native motor katmanı (AGPL).

## Upstream

- Taban: [rustdesk/rustdesk](https://github.com/rustdesk/rustdesk) (AGPL-3.0)
- Bu dizin bir **markalı fork scaffold**’ıdır; tam kaynak henüz `src/` altına clone edilmemiştir.
- Kullanıcıya görünen ürün adı yalnızca **Deekx**’tir. UI string’lerinde, pencere başlıklarında, paket adında ve splash’te üçüncü taraf motor markası kullanılmaz.

## Dizin düzeni

```text
vendor/deekx-engine/
├── README.md              ← bu dosya
├── BRANDING.md            ← patch checklist
├── .gitignore
├── scripts/
│   └── apply-branding.sh  ← upstream vendored olduktan sonra çalıştır
└── src/                   ← (boş) rustdesk kaynak ağacı buraya clone edilir
```

## Hızlı başlangıç (upstream clone)

Kaynak ağacı `src/` içine almak için (shallow, tek branch):

```bash
cd vendor/deekx-engine
git clone --depth 1 --branch master \
  https://github.com/rustdesk/rustdesk.git src
# veya submodule:
# git submodule add --depth 1 https://github.com/rustdesk/rustdesk.git vendor/deekx-engine/src
```

Ardından markalama:

```bash
bash scripts/apply-branding.sh
```

Detaylı checklist: [`BRANDING.md`](./BRANDING.md).

## Lisans

Upstream AGPL-3.0 koşulları geçerlidir. Deekx Engine dağıtımlarında kaynak erişimi ve lisans metni korunmalıdır. Binary’ler git’e commit edilmez.

## CI

GitHub Actions stub: [`.github/workflows/engine-build.yml`](../../.github/workflows/engine-build.yml).
Tam Flutter / Rust masaüstü build, `src/` doldurulduktan sonra etkinleştirilir.

## İlişkili dokümanlar (ana repo)

- [`docs/RUSTDESK_ENGINE.md`](../../docs/RUSTDESK_ENGINE.md) — hibrit sidecar mimarisi
- [`branding/BRAND.md`](../../branding/BRAND.md) — Deekx görsel kimlik
