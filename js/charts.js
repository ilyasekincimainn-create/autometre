// charts.js — Pure CSS/JS Charts
export function BarChart(container, data, options = {}) {
    const { height = 200, barColor = '#0a84ff', showLabels = true, showValues = true, animated = true, formatValue = (v) => v.toLocaleString('tr-TR') } = options;
    container.innerHTML = '';
    container.classList.add('bar-chart-container');
    if (!data || data.length === 0) { container.innerHTML = '<div class="chart-empty">Veri yok</div>'; return; }
    const maxValue = Math.max(...data.map(d => d.value), 1);
    const chart = document.createElement('div');
    chart.className = 'bar-chart';
    chart.style.height = `${height}px`;
    data.forEach((item, index) => {
        const barGroup = document.createElement('div');
        barGroup.className = 'bar-group';
        const barWrapper = document.createElement('div');
        barWrapper.className = 'bar-wrapper';
        if (showValues) {
            const valueLabel = document.createElement('span');
            valueLabel.className = 'bar-value';
            valueLabel.textContent = formatValue(item.value);
            barWrapper.appendChild(valueLabel);
        }
        const bar = document.createElement('div');
        bar.className = 'bar';
        bar.style.backgroundColor = item.color || barColor;
        const targetHeight = (item.value / maxValue) * 100;
        if (animated) { bar.style.height = '0%'; requestAnimationFrame(() => { setTimeout(() => { bar.style.height = `${targetHeight}%`; }, index * 80); }); }
        else { bar.style.height = `${targetHeight}%`; }
        barWrapper.appendChild(bar);
        barGroup.appendChild(barWrapper);
        if (showLabels) { const label = document.createElement('span'); label.className = 'bar-label'; label.textContent = item.label; barGroup.appendChild(label); }
        chart.appendChild(barGroup);
    });
    container.appendChild(chart);
}

export function SparkLine(container, data, options = {}) {
    const { height = 40, barColor = 'rgba(10,132,255,0.6)', barWidth = 6, gap = 3, animated = true } = options;
    container.innerHTML = '';
    container.classList.add('sparkline-container');
    container.style.height = `${height}px`;
    if (!data || data.length === 0) return;
    const maxValue = Math.max(...data, 1);
    const chart = document.createElement('div');
    chart.className = 'sparkline';
    chart.style.height = `${height}px`;
    data.forEach((value, index) => {
        const bar = document.createElement('div');
        bar.className = 'spark-bar';
        bar.style.width = `${barWidth}px`;
        bar.style.marginRight = `${gap}px`;
        bar.style.backgroundColor = barColor;
        const targetHeight = (value / maxValue) * 100;
        if (animated) { bar.style.height = '0%'; requestAnimationFrame(() => { setTimeout(() => { bar.style.height = `${targetHeight}%`; }, index * 50); }); }
        else { bar.style.height = `${targetHeight}%`; }
        chart.appendChild(bar);
    });
    container.appendChild(chart);
}

export function ProgressRing(container, percent, options = {}) {
    const { size = 64, strokeWidth = 5, bgColor = 'rgba(0,0,0,0.06)', animated = true, label = '', showPercent = false } = options;
    let color = options.color;
    if (!color) { if (percent > 60) color = '#30d158'; else if (percent > 30) color = '#ff9f0a'; else color = '#ff3b30'; }
    container.innerHTML = '';
    const radius = (size - strokeWidth) / 2;
    const circumference = 2 * Math.PI * radius;
    const offset = circumference - (percent / 100) * circumference;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', size); svg.setAttribute('height', size); svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
    svg.classList.add('progress-ring');
    const bgCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    bgCircle.setAttribute('cx', size/2); bgCircle.setAttribute('cy', size/2); bgCircle.setAttribute('r', radius);
    bgCircle.setAttribute('fill', 'none'); bgCircle.setAttribute('stroke', bgColor); bgCircle.setAttribute('stroke-width', strokeWidth);
    svg.appendChild(bgCircle);
    const pc = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    pc.setAttribute('cx', size/2); pc.setAttribute('cy', size/2); pc.setAttribute('r', radius);
    pc.setAttribute('fill', 'none'); pc.setAttribute('stroke', color); pc.setAttribute('stroke-width', strokeWidth);
    pc.setAttribute('stroke-linecap', 'round'); pc.setAttribute('transform', `rotate(-90 ${size/2} ${size/2})`);
    pc.style.strokeDasharray = circumference;
    pc.style.transition = animated ? 'stroke-dashoffset 1s cubic-bezier(0.34,1.56,0.64,1)' : 'none';
    if (animated) { pc.style.strokeDashoffset = circumference; requestAnimationFrame(() => { pc.style.strokeDashoffset = offset; }); }
    else { pc.style.strokeDashoffset = offset; }
    svg.appendChild(pc);
    if (showPercent || label) {
        const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        text.setAttribute('x', '50%'); text.setAttribute('y', '50%'); text.setAttribute('dominant-baseline', 'central');
        text.setAttribute('text-anchor', 'middle'); text.setAttribute('fill', color); text.setAttribute('font-size', size * 0.22);
        text.setAttribute('font-weight', '700'); text.setAttribute('font-family', 'Outfit, sans-serif');
        text.textContent = label || `${Math.round(percent)}%`; svg.appendChild(text);
    }
    container.appendChild(svg);
}

export function countUp(element, target, options = {}) {
    const { duration = 700, decimals = 0, prefix = '', suffix = '', formatter = null } = options;
    const startTime = performance.now();
    function update(currentTime) {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        const current = target * eased;
        element.textContent = prefix + (formatter ? formatter(current) : current.toFixed(decimals)) + suffix;
        if (progress < 1) requestAnimationFrame(update);
        else element.textContent = prefix + (formatter ? formatter(target) : target.toFixed(decimals)) + suffix;
    }
    requestAnimationFrame(update);
}
