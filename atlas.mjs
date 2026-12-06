const regions = {
    berezovka: {
        name: 'Берёзовка',
        map: 'berezovka-atlas',
        image: 'road',
        alt: 'Игровой кадр снежной колеи в Берёзовке',
        text: 'Дома и гараж стоят у перекрёстка. С северной стороны колея выходит к окраине.',
        landmarks: [
            { label: 'Дома', title: 'Дома у дороги', text: 'Осмотри комнаты и контейнеры. Внутри могут остаться припасы и снаряжение для следующей вылазки.', image: 'loot', alt: 'Интерьер дома в Берёзовке', x: 0.434, y: 0.448 },
            { label: 'Гараж', title: 'Гараж', text: 'Сверни с дороги к хозяйственным постройкам. Там можно найти материалы для крафта.', image: 'garage', alt: 'Гараж у снежной колеи', x: 0.496, y: 0.565 },
            { label: 'Окраина', title: 'Окраина', text: 'За крайними домами дорога выходит из деревни. Осмотрись перед следующим переходом.', image: 'edge', alt: 'Снежная окраина Берёзовки', x: 0.593, y: 0.311 },
        ],
    },
    pokrovka: {
        name: 'Покровка',
        map: 'pokrovka-atlas',
        image: 'servers-pokrovka',
        alt: 'Улицы Покровки на карте кооператива',
        text: 'На западной стороне стоит церковь. Магазин «Продукты» ищи у южного поворота дороги.',
        landmarks: [
            { label: 'Церковь', title: 'Церковь на западе', text: 'Колокольня выделяется среди крыш. По ней удобно ориентироваться, когда подходишь к деревне с запада.', image: 'pokrovka-church', alt: 'Церковь в Покровке', x: 0.319, y: 0.280 },
            { label: 'Магазин', title: 'Магазин «Продукты»', text: 'Проверь здание у южной колеи. От магазина дорога ведёт обратно через жилые дома.', image: 'pokrovka-shop', alt: 'Магазин «Продукты» в Покровке', x: 0.642, y: 0.801 },
        ],
    },
    krutoyar: {
        name: 'Крутояр',
        map: 'krutoyar-atlas',
        image: 'krutoyar-street',
        alt: 'Главная улица Крутояра и дома у дороги',
        text: 'Длинная колея проходит через посёлок. На западе рядом с жилыми домами остались руины.',
        landmarks: [
            { label: 'Улица', title: 'Главная улица', text: 'Осматривай дома по обе стороны дороги. На колею можно вернуться через дворы.', image: 'krutoyar-street', alt: 'Дома вдоль главной улицы Крутояра', x: 0.432, y: 0.436 },
            { label: 'Руины', title: 'Руины на западе', text: 'Разрушенные строения отмечают западный подход к посёлку. Отсюда видно, где начинается жилая улица.', image: 'krutoyar-ruins', alt: 'Снежные руины на западе Крутояра', x: 0.197, y: 0.502 },
        ],
    },
};

const asset = (name) => `assets/${name}.webp`;
const mapButton = (text, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.dataset.landmark = index;
    button.setAttribute('aria-pressed', 'false');
    return button;
};

export function setupAtlas(shouldAnimate) {
    const root = document.querySelector('#world');
    const viewport = root.querySelector('.interactive-map');
    const canvas = viewport.querySelector('.map-canvas');
    const map = canvas.querySelector('img');
    const controls = root.querySelector('#atlas-landmarks');
    const pins = canvas.querySelector('.map-pins');
    const reset = root.querySelector('#reset-map');
    const regionButtons = root.querySelectorAll('[data-region]');
    const dialog = document.querySelector('#map-dialog');
    const dialogImage = dialog.querySelector('img');
    const width = Number(map.getAttribute('width'));
    const height = Number(map.getAttribute('height'));
    let region;
    let focused = null;
    let camera;
    let animation = 0;

    function paintCamera(view) {
        camera = view;
        canvas.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
        canvas.style.setProperty('--pin-scale', 1 / view.scale);
    }

    function fitMap(animate = false) {
        cancelAnimationFrame(animation);
        const viewWidth = viewport.clientWidth;
        const viewHeight = viewport.clientHeight;
        const fit = Math.min(viewWidth / width, viewHeight / height);
        if (!fit) return;
        const scale = focused ? fit * 2.45 : fit;
        const offset = (available, size, coordinate) => {
            const rendered = size * scale;
            if (!focused || rendered <= available) return (available - rendered) / 2;
            return Math.min(0, Math.max(available - rendered, available / 2 - coordinate * rendered));
        };
        const target = { x: offset(viewWidth, width, focused?.x), y: offset(viewHeight, height, focused?.y), scale };
        if (!animate || !camera || !shouldAnimate()) {
            paintCamera(target);
            return;
        }
        const start = camera;
        const startTime = performance.now();
        const frame = (now) => {
            const t = Math.min(1, (now - startTime) / 540);
            const ease = t * t * (3 - 2 * t);
            paintCamera({ x: start.x + (target.x - start.x) * ease, y: start.y + (target.y - start.y) * ease,
                scale: start.scale + (target.scale - start.scale) * ease });
            if (t < 1) animation = requestAnimationFrame(frame);
        };
        animation = requestAnimationFrame(frame);
    }

    function selectLandmark(index, animate = true) {
        focused = region.landmarks[index] ?? null;
        const detail = focused ?? region;
        root.querySelectorAll('[data-landmark]').forEach((button) => {
            const active = Number(button.dataset.landmark) === index;
            button.setAttribute('aria-pressed', String(active));
            button.hidden = button.classList.contains('pin') && focused !== null && !active;
        });
        const image = root.querySelector('#place-image');
        image.src = asset(detail.image);
        image.alt = detail.alt;
        root.querySelector('#place-title').textContent = detail.title ?? region.name;
        root.querySelector('#place-description').textContent = detail.text;
        reset.disabled = !focused;
        fitMap(animate);
    }

    function selectRegion(key) {
        region = regions[key];
        regionButtons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.region === key)));
        map.src = asset(region.map);
        map.alt = `Карта посёлка ${region.name} и его окрестностей`;
        root.querySelector('#atlas-current').textContent = region.name;
        controls.replaceChildren(...region.landmarks.map((point, index) => mapButton(point.label, index)));
        pins.replaceChildren(...region.landmarks.map((point, index) => {
            const pin = mapButton(String(index + 1).padStart(2, '0'), index);
            pin.className = 'pin';
            pin.setAttribute('aria-label', `Приблизить локацию «${point.label}»`);
            pin.style.left = `${point.x * 100}%`;
            pin.style.top = `${point.y * 100}%`;
            return pin;
        }));
        selectLandmark(null, false);
    }

    root.addEventListener('click', (event) => {
        const button = event.target.closest('button');
        if (button?.dataset.region) selectRegion(button.dataset.region);
        if (button?.dataset.landmark !== undefined) selectLandmark(Number(button.dataset.landmark));
    });
    reset.addEventListener('click', () => {
        selectLandmark(null);
        controls.firstElementChild.focus();
    });
    root.querySelector('#expand-map').addEventListener('click', () => {
        dialogImage.src = asset(region.map);
        dialogImage.alt = map.alt;
        dialog.querySelector('figcaption').textContent = region.name;
        dialog.showModal();
    });
    dialog.querySelector('.close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (event) => {
        if (event.target === dialog) dialog.close();
    });

    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    selectRegion('berezovka');
    new ResizeObserver(() => fitMap()).observe(viewport);
}
