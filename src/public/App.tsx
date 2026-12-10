import { useState } from 'react';
import { BOXES, formatVnd } from '../../shared/preorder';
import { PreorderForm } from './PreorderForm';

const FAQ = [
  ['Khi nào tôi nhận được hàng?', 'Tiệm giao và nhận hàng từ 20/01 đến 05/02/2027 (13 đến 29 tháng Chạp). Bạn chọn ngày khi đặt, tiệm gọi lại để chốt giờ.'],
  ['Thanh toán thế nào?', 'Thanh toán khi nhận hàng, bằng tiền mặt hoặc chuyển khoản. Trang web không thu tiền và không hỏi số thẻ.'],
  ['Phí giao hàng bao nhiêu?', 'Giao trong TP.HCM, phí theo khoảng cách, tiệm báo khi gọi xác nhận. Tự đến lấy tại tiệm thì không mất phí.'],
  ['Bánh để được bao lâu?', 'Bánh quy bơ để được 3 tuần trong hộp kín, nơi khô ráo. Mứt gừng để được 2 tháng. Không dùng chất bảo quản.'],
  ['Tôi muốn đổi hoặc huỷ đơn?', 'Gọi tiệm trước ngày nhận ít nhất 2 ngày, kèm mã đơn MAY-…, tiệm đổi hoặc huỷ giúp bạn.'],
  ['Đặt trên 50 hộp cho công ty?', 'Mỗi đơn online tối đa 50 hộp. Đặt nhiều hơn hoặc cần in thiệp riêng, bạn gọi tiệm để được báo giá.'],
] as const;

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

      <header className="sticky top-0 z-30 bg-red text-cream shadow-[0_2px_0_var(--may-gold)]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <a href="/" className="flex min-h-11 min-w-0 items-center gap-2.5" aria-label="Tiệm bánh Mây, về đầu trang">
            <img src="/img/logo-may.svg" alt="" width="40" height="40" className="size-10 shrink-0" />
            <span className="truncate text-lg leading-tight font-bold">
              Tiệm bánh Mây
              <span className="block text-xs font-semibold text-gold-soft">Hộp quà Tết 2027</span>
            </span>
          </a>
          <a href="#dat-truoc" className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-cream px-4 text-[15px] font-bold text-red-dark hover:bg-gold-soft">
            Đặt trước
          </a>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden" aria-labelledby="hero-title">
          <img src="/img/canh-dao.svg" alt="" width="320" height="200" className="pointer-events-none absolute -top-2 right-0 hidden w-72 opacity-90 sm:block lg:-top-6 lg:w-80" />
          <div className="relative mx-auto grid max-w-6xl gap-8 px-4 pt-10 pb-12 sm:px-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center lg:pt-16 lg:pb-20">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-gold bg-white/70 px-3 py-1 text-sm font-semibold text-red-dark">
                <span className="size-2 rounded-full bg-peach" aria-hidden="true" />
                Đặt trước 10/01 tặng túi bánh quy gừng
              </p>
              <h1 id="hero-title" className="mt-4 max-w-xl text-[32px] leading-[1.15] font-bold text-balance text-red-dark sm:text-[42px] lg:text-5xl">
                Bánh Tết nhà làm, gói trọn trong hộp quà
              </h1>
              <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-ink/85">
                Bánh quy bơ nướng mỗi sáng, mứt gừng sên tay, trà ô long Bảo Lộc. Ba hộp quà cho ba kiểu biếu, nhận tại tiệm hoặc giao tận nhà trong TP.HCM.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <a href="#dat-truoc" className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-red px-6 text-[17px] font-bold text-cream shadow-[0_3px_0_var(--may-red-dark)] hover:bg-red-dark sm:w-auto">
                  Đặt hộp quà
                </a>
                <a href="#hop-qua" className="inline-flex min-h-12 w-full items-center justify-center rounded-full border-2 border-red-dark px-6 text-[17px] font-semibold text-red-dark hover:bg-gold-soft sm:w-auto">
                  Xem 3 hộp quà
                </a>
              </div>
              <ul className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-[15px] text-ink/85">
                {['Nhận 20/01 – 05/02', 'Thanh toán khi nhận', '1 – 50 hộp mỗi đơn'].map((t) => (
                  <li key={t} className="flex items-center gap-2 whitespace-nowrap">
                    <span className="size-1.5 shrink-0 rotate-45 bg-gold" aria-hidden="true" />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            <div className="relative mx-auto w-full max-w-md">
              <div className="rounded-[28px] border-2 border-gold bg-white p-3 shadow-[0_18px_40px_-24px_rgba(122,23,18,.5)]">
                <img src="/img/hop-sum-vay.svg" alt="Hộp Sum Vầy màu đỏ son, viền vàng kim, thắt nơ vàng" width="480" height="360" className="h-auto w-full rounded-[20px]" />
              </div>
              <p className="absolute -bottom-4 left-4 rounded-full bg-gold px-4 py-1.5 text-sm font-bold text-ink shadow">Bán chạy nhất · {formatVnd(590_000)}</p>
            </div>
          </div>
        </section>

        <section id="hop-qua" className="scroll-mt-20 border-y-2 border-gold/70 bg-white/60" aria-labelledby="boxes-title">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 md:py-16">
            <h2 id="boxes-title" className="text-3xl font-bold text-red-dark">Ba hộp quà Tết</h2>
            <p className="mt-2 max-w-2xl text-ink/80">Mỗi hộp đều có thiệp chúc Tết. Giá đã gồm hộp và túi xách.</p>
            <ul className="mt-8 grid gap-5 md:grid-cols-3">
              {BOXES.map((b) => {
                const featured = b.id === 'hop-sum-vay';
                return (
                  <li
                    key={b.id}
                    className={`flex min-w-0 flex-col overflow-hidden rounded-3xl border-2 ${featured ? 'border-gold bg-gold-soft' : 'border-ink/10 bg-cream'}`}
                  >
                    <img
                      src={`/img/${b.id}.svg`}
                      alt={`${b.name}: ${b.contents.join(', ')}`}
                      width="480"
                      height="360"
                      loading="lazy"
                      decoding="async"
                      className="h-auto w-full"
                    />
                    <div className="flex flex-1 flex-col p-5">
                      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
                        <div className="min-w-0">
                          <p className={`mb-1 text-xs font-bold tracking-wide whitespace-nowrap text-red uppercase ${featured ? '' : 'invisible'}`} aria-hidden={!featured}>
                            Bán chạy nhất
                          </p>
                          <h3 className="text-xl font-bold text-red-dark">{b.name}</h3>
                        </div>
                        <span className={`shrink-0 rounded-full px-3 py-1 font-bold ${featured ? 'bg-red text-cream' : 'bg-gold text-ink'}`}>{formatVnd(b.price)}</span>
                      </div>
                      <p className="mt-2 text-[15px] text-ink/80">{b.blurb}</p>
                      <ul className="mt-3 mb-5 grid gap-1 text-[15px]">
                        {b.contents.map((c) => (
                          <li key={c} className="flex items-center gap-2">
                            <span className="size-1.5 shrink-0 rounded-full bg-peach" aria-hidden="true" />
                            {c}
                          </li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        onClick={() => pick(b.id)}
                        className="mt-auto inline-flex min-h-11 items-center justify-center self-start rounded-full bg-red px-5 font-bold text-cream hover:bg-red-dark"
                        >
                        Chọn hộp này<span className="sr-only"> {b.name}</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <section id="dat-truoc" className="scroll-mt-16" aria-labelledby="order-title">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:py-16">
            <div>
              <h2 id="order-title" className="text-3xl font-bold text-red-dark">Đặt trước hộp quà</h2>
              <p className="mt-3 text-ink/85">Điền trong một phút. Tiệm gọi xác nhận trong 24 giờ, bạn thanh toán khi nhận hàng.</p>
              <ol className="mt-6 grid gap-4">
                {[
                  ['Chọn hộp và ngày nhận', 'Từ 20/01 đến 05/02/2027.'],
                  ['Nhận mã đơn MAY-…', 'Hiện ngay sau khi gửi, bạn chụp lại để tra cứu.'],
                  ['Tiệm gọi xác nhận', 'Chốt giờ nhận, lời chúc trên thiệp.'],
                ].map(([t, s], i) => (
                  <li key={t} className="flex gap-3">
                    <span className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-gold bg-white font-bold text-red-dark">{i + 1}</span>
                    <span>
                      <span className="block font-semibold">{t}</span>
                      <span className="block text-[15px] text-ink/75">{s}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
            <div className="rounded-3xl border-2 border-gold bg-cream p-4 sm:p-7 sm:shadow-[0_0_0_6px_var(--may-cream),0_0_0_8px_var(--may-red)]">
              <PreorderForm box={box} onBoxChange={setBox} />
            </div>
          </div>
        </section>

        <section className="border-t-2 border-gold/70 bg-white/60" aria-labelledby="faq-title">
          <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 md:py-16">
            <h2 id="faq-title" className="text-3xl font-bold text-red-dark">Câu hỏi thường gặp</h2>
            <div className="mt-6 divide-y divide-gold/50 rounded-2xl border-2 border-gold/70 bg-cream">
              {FAQ.map(([q, a]) => (
                <details key={q} className="group px-5 py-1">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 font-semibold [&::-webkit-details-marker]:hidden">
                    {q}
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-gold-soft text-red-dark transition group-open:rotate-45" aria-hidden="true">
                      +
                    </span>
                  </summary>
                  <p className="pb-4 text-[15px] leading-relaxed text-ink/85">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="visit-title">
          <div className="mx-auto grid max-w-6xl gap-6 px-4 py-12 sm:px-6 md:grid-cols-2 md:py-16">
            <div>
              <h2 id="visit-title" className="text-3xl font-bold text-red-dark">Ghé tiệm</h2>
              <address className="mt-4 grid gap-2 text-[17px] not-italic">
                <span>12 Kỳ Đồng, phường Nhiêu Lộc, TP.HCM</span>
                <span>
                  Điện thoại{' '}
                  <a href="tel:0901234567" className="inline-flex min-h-11 items-center font-semibold text-red-dark underline decoration-gold decoration-2 underline-offset-4">
                    0901 234 567
                  </a>
                </span>
                <span>Mở cửa 8:00 – 20:00 mỗi ngày, Tết nghỉ mùng 1 – mùng 4.</span>
              </address>
            </div>
            <div className="rounded-3xl border-2 border-gold bg-gold-soft p-6">
              <p className="text-lg font-bold text-red-dark">Lì xì cho đơn sớm</p>
              <p className="mt-2 text-ink/85">Đơn đặt trước 10/01/2027 được tặng thêm một túi bánh quy gừng nhỏ, bỏ sẵn trong hộp.</p>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-red-dark text-cream">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="font-semibold">Tiệm bánh Mây · Chúc mừng năm mới 2027</p>
          <p className="text-gold-soft">Dự án mẫu: tên tiệm, sản phẩm và số điện thoại là giả định.</p>
        </div>
      </footer>
    </>
  );
}
