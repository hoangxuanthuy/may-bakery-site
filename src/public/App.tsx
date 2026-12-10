import { useState } from 'react';
import { BOXES, formatVnd } from '../../shared/preorder';
import { GiftBox, MaiBranch, Ornament, type Variant } from './art';
import { PreorderForm } from './PreorderForm';

const FAQ = [
  ['Khi nào tôi nhận được hàng?', 'Tiệm giao và nhận hàng từ 20/01 đến 05/02/2027 (13 đến 29 tháng Chạp). Bạn chọn ngày khi đặt, tiệm gọi lại để chốt giờ.'],
  ['Thanh toán thế nào?', 'Thanh toán khi nhận hàng, bằng tiền mặt hoặc chuyển khoản. Trang web không thu tiền và không hỏi số thẻ.'],
  ['Phí giao hàng bao nhiêu?', 'Giao trong TP.HCM, phí theo khoảng cách, tiệm báo khi gọi xác nhận. Tự đến lấy tại tiệm thì không mất phí.'],
  ['Bánh để được bao lâu?', 'Bánh quy bơ để được 3 tuần trong hộp kín, nơi khô ráo. Mứt gừng để được 2 tháng. Không dùng chất bảo quản.'],
  ['Tôi muốn đổi hoặc huỷ đơn?', 'Gọi tiệm trước ngày nhận ít nhất 2 ngày, kèm mã đơn MAY-…, tiệm đổi hoặc huỷ giúp bạn.'],
  ['Đặt trên 50 hộp cho công ty?', 'Mỗi đơn online tối đa 50 hộp. Đặt nhiều hơn hoặc cần in thiệp riêng, bạn gọi tiệm để được báo giá.'],
] as const;

const PROMISES = [
  ['Nướng mỗi sáng', 'Mẻ bánh ra lò lúc 5 giờ, gói trong ngày.', 'M6 22h20M8 22V12a8 8 0 0 1 16 0v10M12 22v-6h8v6M16 4v2'],
  ['Bơ thật, không chất bảo quản', 'Đường mía, gừng sên tay, trà Bảo Lộc.', 'M16 4c6 6 9 10 9 14a9 9 0 0 1-18 0c0-4 3-8 9-14zM12 18a4 4 0 0 0 4 4'],
  ['Gói tay, kèm thiệp', 'Lời chúc viết theo ý bạn, đóng dấu son.', 'M5 11h22v15H5zM5 16h22M16 11v15M16 11c-3-6-9-6-8-2s8 2 8 2c3-6 9-6 8-2s-8 2-8 2'],
] as const;

/** Where each petal starts (%), how long it falls and its delay (s): the hero looks the same every visit. */
const PETALS = [
  [58, 11, 0],
  [63, 14, 3],
  [68, 12, 6],
  [73, 16, 1.5],
  [78, 13, 8],
  [83, 15, 4],
  [88, 12, 10],
  [93, 17, 2],
  [99, 14, 7],
] as const;

const STAGE: Record<Variant, string> = {
  'hop-an-nhien': 'bg-[radial-gradient(70%_70%_at_50%_45%,#fff8ec,#efdcb8)]',
  'hop-sum-vay': 'bg-[radial-gradient(70%_70%_at_50%_45%,#fff3d1,#f2c14e)]',
  'hop-phu-quy': 'bg-[radial-gradient(70%_70%_at_50%_40%,#4a2420,#1a0b09)]',
};

const smooth = (): ScrollBehavior => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

export function App() {
  const [box, setBox] = useState('');

  const pick = (id: string) => {
    setBox(id);
    document.getElementById('dat-truoc')?.scrollIntoView({ behavior: smooth(), block: 'start' });
    // Move keyboard and screen-reader focus with the scroll, onto the box just chosen.
    requestAnimationFrame(() =>
      document.querySelector<HTMLInputElement>(`#dat-truoc input[name="box"][value="${id}"]`)?.focus({ preventScroll: true }),
    );
  };

  return (
    <>
      <a href="#dat-truoc" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-cream focus:px-4 focus:py-2">
        Tới form đặt trước
      </a>

      <header className="sticky top-0 z-30 border-b-2 border-gold bg-lacquer text-cream">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <a href="/" className="flex min-h-11 min-w-0 items-center gap-2.5" aria-label="Tiệm bánh Mây, về đầu trang">
            <img src="/img/logo-may.svg" alt="" width="40" height="40" className="size-10 shrink-0" />
            <span className="truncate font-display text-xl leading-tight font-bold">
              Tiệm bánh Mây
              <span className="block font-sans text-xs font-semibold tracking-wide text-gold-bright">
                Hộp quà Tết <span className="hidden sm:inline">Đinh Mùi </span>2027
              </span>
            </span>
          </a>
          <a
            href="#dat-truoc"
            className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-gold-bright px-4 text-[15px] font-bold text-lacquer transition hover:bg-gold-soft sm:px-5"
          >
            Đặt trước
          </a>
        </div>
      </header>

      <main>
        <section className="lacquer relative overflow-hidden text-cream" aria-labelledby="hero-title">
          {PETALS.map(([left, duration, delay]) => (
            <span key={left} className={`petal ${left < 80 ? 'max-sm:hidden' : ''}`} style={{ left: `${left}%`, animationDuration: `${duration}s`, animationDelay: `${delay}s` }} aria-hidden="true" />
          ))}
          <MaiBranch className="pointer-events-none absolute -top-8 -right-14 w-44 opacity-80 sm:-top-6 sm:-right-8 sm:w-80 sm:opacity-95 lg:right-0 lg:w-[26rem]" />
          <div className="relative mx-auto grid max-w-6xl gap-4 px-4 pt-10 pb-20 sm:px-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:items-center lg:gap-10 lg:pt-16 lg:pb-28">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-gold-bright/70 bg-black/15 px-3.5 py-1.5 text-sm font-semibold text-gold-soft">
                <span className="size-2 rotate-45 bg-gold-bright" aria-hidden="true" />
                Đặt trước 10/01 tặng túi bánh quy gừng
              </p>
              <h1 id="hero-title" className="mt-5 font-display text-[38px] leading-[1.08] font-bold text-balance min-[380px]:text-[40px] sm:text-[54px] lg:text-[58px]">
                Bánh Tết nhà&nbsp;làm, <em className="gold-text block pr-1 pb-1 text-balance">gói trọn trong hộp quà</em>
              </h1>
              <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-cream/85">
                Bánh quy bơ nướng mỗi sáng, mứt gừng sên tay, trà ô long Bảo Lộc. Ba hộp quà cho ba kiểu biếu, nhận tại tiệm hoặc giao tận nhà trong TP.HCM.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <a
                  href="#dat-truoc"
                  className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-gold-bright px-7 text-[17px] font-bold text-lacquer shadow-[0_4px_0_#b07a12] transition hover:-translate-y-0.5 hover:bg-gold-soft sm:w-auto"
                >
                  Đặt hộp quà
                </a>
                <a
                  href="#hop-qua"
                  className="inline-flex min-h-12 w-full items-center justify-center rounded-full border-2 border-cream/70 px-7 text-[17px] font-semibold text-cream transition hover:border-gold-bright hover:text-gold-soft sm:w-auto"
                >
                  Xem 3 hộp quà
                </a>
              </div>
              <dl className="mt-9 grid max-w-xl grid-cols-3 divide-x divide-gold-bright/30 rounded-2xl border border-gold-bright/40 bg-black/15 text-center">
                {[
                  ['Nhận hàng', '20/01 – 05/02'],
                  ['Thanh toán', 'Khi nhận'],
                  ['Mỗi đơn', '1 – 50 hộp'],
                ].map(([k, v]) => (
                  <div key={k} className="min-w-0 px-1.5 py-3">
                    <dt className="text-[11px] font-semibold tracking-wide text-gold-soft/85 uppercase sm:text-xs">{k}</dt>
                    <dd className="mt-0.5 text-[13px] font-bold whitespace-nowrap min-[380px]:text-[14px] sm:text-base">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="relative mx-auto w-full max-w-md lg:max-w-none">
              <div className="absolute inset-[4%] rounded-full bg-[radial-gradient(circle,rgb(242_193_78/0.42),transparent_65%)]" aria-hidden="true" />
              <GiftBox
                variant="hop-sum-vay"
                float
                title="Hộp Sum Vầy sơn mài đỏ, nắp mở thấy bánh quy bơ, hũ mứt gừng và hộp trà"
                className="relative h-auto w-full drop-shadow-[0_24px_30px_rgb(0_0_0/0.35)]"
              />
              <p className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full border-2 border-gold-bright bg-lacquer px-4 py-1.5 text-sm font-bold whitespace-nowrap text-gold-soft shadow-lg">
                Bán chạy nhất · {formatVnd(590_000)}
              </p>
            </div>
          </div>
          <svg viewBox="0 0 1440 40" preserveAspectRatio="none" className="absolute bottom-0 left-0 block h-6 w-full text-cream sm:h-10" aria-hidden="true">
            <path
              d="M0 40V20C60 20 60 4 120 4S180 20 240 20 300 4 360 4 420 20 480 20 540 4 600 4 660 20 720 20 780 4 840 4 900 20 960 20 1020 4 1080 4 1140 20 1200 20 1260 4 1320 4 1380 20 1440 20V40Z"
              fill="currentColor"
            />
          </svg>
        </section>

        <section className="paper" aria-label="Cam kết của tiệm">
          <ul className="mx-auto grid max-w-6xl gap-5 px-4 py-9 sm:grid-cols-3 sm:px-6">
            {PROMISES.map(([t, s, icon]) => (
              <li key={t} className="flex items-start gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-full border-2 border-gold bg-white text-red-dark">
                  <svg viewBox="0 0 32 32" className="size-6" aria-hidden="true">
                    <path d={icon} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <span>
                  <span className="block font-bold text-red-dark">{t}</span>
                  <span className="block text-[15px] text-pretty text-ink/75">{s}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section id="hop-qua" className="paper scroll-mt-16" aria-labelledby="boxes-title">
          <div className="mx-auto max-w-6xl px-4 pt-6 pb-16 sm:px-6 md:pb-24">
            <div className="text-center">
              <h2 id="boxes-title" className="font-display text-[34px] leading-tight font-bold text-balance text-red-dark sm:text-[44px]">
                Ba hộp quà, ba kiểu&nbsp;biếu
              </h2>
              <Ornament className="mx-auto mt-3 w-40 text-gold" />
              <p className="mx-auto mt-3 max-w-xl text-balance text-ink/80">Mỗi hộp đều có thiệp chúc Tết, giá đã gồm hộp và túi xách. Bấm “Xem bên trong” để mở&nbsp;nắp.</p>
            </div>
            <ul className="mt-14 grid gap-6 md:grid-cols-3">
              {BOXES.map((b) => (
                <BoxCard key={b.id} box={b} chosen={box === b.id} onPick={() => pick(b.id)} />
              ))}
            </ul>
          </div>
        </section>

        <section id="dat-truoc" className="lacquer scroll-mt-16" aria-labelledby="order-title">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 md:py-20">
            <div className="text-center text-cream">
              <h2 id="order-title" className="font-display text-[34px] leading-tight font-bold text-balance sm:text-[44px]">
                Đặt trước hộp quà
              </h2>
              <Ornament className="mx-auto mt-3 w-40 text-gold-bright" />
              <ol className="mx-auto mt-5 flex w-fit flex-col items-start gap-x-6 gap-y-2 text-left text-[15px] text-cream/85 sm:w-auto sm:max-w-3xl sm:flex-row sm:flex-wrap sm:justify-center">
                {['Chọn hộp và ngày nhận', 'Nhận mã đơn ngay sau khi gửi', 'Tiệm gọi xác nhận trong 24 giờ'].map((t, i) => (
                  <li key={t} className="flex items-center gap-2">
                    <span className="grid size-6 place-items-center rounded-full bg-gold-bright text-xs font-bold text-lacquer">{i + 1}</span>
                    {t}
                  </li>
                ))}
              </ol>
            </div>
            <div className="mt-10">
              <PreorderForm box={box} onBoxChange={setBox} />
            </div>
          </div>
        </section>

        <section className="paper" aria-labelledby="faq-title">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-14">
            <div>
              <h2 id="faq-title" className="font-display text-[34px] leading-tight font-bold text-balance text-red-dark sm:text-[44px]">
                Câu hỏi thường gặp
              </h2>
              <Ornament className="mt-3 w-40 text-gold" />
              <p className="mt-4 text-ink/80">Không thấy câu bạn cần? Gọi tiệm, cô Mây nghe máy từ 8 giờ sáng.</p>
              <a
                href="tel:0901234567"
                className="mt-5 inline-flex min-h-12 items-center rounded-full border-2 border-red-dark px-6 font-bold text-red-dark transition hover:bg-red-dark hover:text-cream"
              >
                Gọi 0901 234 567
              </a>
              <GiftBox variant="hop-an-nhien" open className="mt-10 hidden h-auto w-56 -rotate-3 lg:block" />
            </div>
            <div className="self-start divide-y divide-gold/50 rounded-3xl border-2 border-gold/70 bg-white/85 shadow-[0_20px_40px_-30px_rgb(92_14_10/0.5)]">
              {FAQ.map(([q, a]) => (
                <details key={q} className="group px-5 sm:px-6">
                  <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-3 text-[17px] font-semibold [&::-webkit-details-marker]:hidden">
                    <span className="text-balance">{q}</span>
                    <span
                      className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-gold text-lg leading-none text-red-dark transition group-open:rotate-45 group-open:bg-gold-bright"
                      aria-hidden="true"
                    >
                      +
                    </span>
                  </summary>
                  <p className="pb-5 text-[15px] leading-relaxed text-ink/85">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="paper border-t-2 border-gold/50" aria-labelledby="visit-title">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 md:grid-cols-2 md:items-center md:py-20">
            <div>
              <h2 id="visit-title" className="font-display text-[34px] leading-tight font-bold text-balance text-red-dark sm:text-[44px]">
                Ghé tiệm
              </h2>
              <Ornament className="mt-3 w-40 text-gold" />
              <address className="mt-5 grid gap-2 text-[17px] not-italic">
                <span>12 Kỳ Đồng, phường Nhiêu Lộc, TP.HCM</span>
                <span>
                  Điện thoại{' '}
                  <a href="tel:0901234567" className="inline-flex min-h-11 items-center font-semibold text-red-dark underline decoration-gold decoration-2 underline-offset-4">
                    0901 234 567
                  </a>
                </span>
                <span>Mở cửa 8:00 – 20:00 mỗi ngày, Tết nghỉ mùng 1 – mùng 4.</span>
              </address>
              <a
                href="https://www.google.com/maps/search/?api=1&query=12%20K%E1%BB%B3%20%C4%90%E1%BB%93ng%2C%20Nhi%C3%AAu%20L%E1%BB%99c%2C%20TP.HCM"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 inline-flex min-h-12 items-center rounded-full bg-red px-6 font-bold text-cream shadow-[0_3px_0_var(--may-red-dark)] transition hover:bg-red-dark"
              >
                Chỉ đường tới tiệm<span className="sr-only"> (mở Google Maps)</span>
              </a>
            </div>
            <div className="lacquer relative mx-auto w-full max-w-md overflow-hidden rounded-[28px] border-2 border-gold-bright px-7 pt-14 pb-9 text-cream shadow-[0_24px_40px_-24px_rgb(92_14_10/0.8)]">
              <svg viewBox="0 0 400 70" preserveAspectRatio="none" className="absolute inset-x-0 top-0 h-16 w-full" aria-hidden="true">
                <path d="M-2 -2H402V10L200 66L-2 10Z" fill="#7a1712" stroke="#f2c14e" strokeWidth="2" />
              </svg>
              <span className="relative mx-auto -mt-6 grid size-16 place-items-center rounded-full border-2 border-gold-soft bg-gold-bright font-display text-2xl font-bold text-lacquer shadow-lg">
                Lộc
              </span>
              <p className="relative mt-5 text-center font-display text-2xl font-bold text-gold-soft">Lì xì cho đơn sớm</p>
              <p className="relative mx-auto mt-2 max-w-sm text-center text-cream/85">Đơn đặt trước 10/01/2027 được tặng thêm một túi bánh quy gừng nhỏ, bỏ sẵn trong hộp.</p>
            </div>
          </div>
        </section>
      </main>

      <footer className="lacquer border-t-2 border-gold text-cream">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-9 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="font-display text-lg font-bold text-balance text-gold-soft">Tiệm bánh Mây · An khang thịnh vượng&nbsp;2027</p>
          <p className="text-cream/75">Dự án mẫu: tên tiệm, sản phẩm và số điện thoại là giả định.</p>
        </div>
      </footer>
    </>
  );
}

function BoxCard({ box, chosen, onPick }: { box: (typeof BOXES)[number]; chosen: boolean; onPick: () => void }) {
  const [open, setOpen] = useState(false);
  const [hover, setHover] = useState(false);
  const featured = box.id === 'hop-sum-vay';
  const variant = box.id as Variant;
  return (
    <li
      className={`relative flex h-full min-w-0 flex-col overflow-hidden rounded-[28px] border-2 bg-white transition duration-300 hover:shadow-[0_30px_50px_-30px_rgb(92_14_10/0.6)] ${
        featured ? 'border-gold shadow-[0_24px_44px_-28px_rgb(92_14_10/0.55)] md:-translate-y-3 md:hover:-translate-y-4' : 'border-gold/40 hover:-translate-y-1'
      }`}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      {featured && (
        <p className="absolute top-4 left-4 z-10 rounded-full bg-gold-bright px-3 py-1 text-xs font-bold tracking-wide text-lacquer uppercase shadow">Bán chạy nhất</p>
      )}
      <div className={`relative px-4 pt-8 pb-12 sm:pb-14 ${STAGE[variant]}`}>
        {variant === 'hop-phu-quy' && (
          <div className="absolute inset-x-0 top-4 bottom-10 bg-[radial-gradient(circle_at_50%_58%,rgb(247_214_138/0.32),transparent_62%)]" aria-hidden="true" />
        )}
        <GiftBox variant={variant} open={open || hover} title={`${box.name}: ${box.contents.join(', ')}`} className="relative mx-auto h-auto w-full max-w-[320px]" />
        <button
          type="button"
          aria-pressed={open}
          onClick={() => setOpen((v) => !v)}
          className={`absolute right-3 bottom-2 inline-flex sm:bottom-3 min-h-11 items-center rounded-full px-4 text-sm font-semibold transition ${
            variant === 'hop-phu-quy' ? 'bg-black/35 text-cream hover:bg-black/50' : 'bg-white/85 text-red-dark hover:bg-white'
          }`}
        >
          {open ? 'Đóng nắp' : 'Xem bên trong'}
          <span className="sr-only"> {box.name}</span>
        </button>
      </div>
      <div className="flex flex-1 flex-col border-t-2 border-gold/40 p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h3 className="font-display text-2xl font-bold text-red-dark">{box.name}</h3>
          <span className="font-display text-2xl font-bold whitespace-nowrap text-red">{formatVnd(box.price)}</span>
        </div>
        <p className="mt-2 text-[15px] leading-relaxed text-ink/80">{box.blurb}</p>
        <ul className="mt-4 mb-6 grid gap-1.5 text-[15px]">
          {box.contents.map((c) => (
            <li key={c} className="flex items-center gap-2.5">
              <span className="size-1.5 shrink-0 rotate-45 bg-gold" aria-hidden="true" />
              {c}
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={onPick}
          className={`mt-auto inline-flex min-h-12 items-center justify-center rounded-full px-6 text-[16px] font-bold transition ${
            chosen ? 'bg-jade text-cream' : 'bg-red text-cream shadow-[0_3px_0_var(--may-red-dark)] hover:bg-red-dark'
          }`}
        >
          {chosen ? 'Đã chọn · tới form đặt' : 'Chọn hộp này'}
          <span className="sr-only"> {box.name}</span>
        </button>
      </div>
    </li>
  );
}
