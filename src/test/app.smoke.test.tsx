// @vitest-environment jsdom
/// UI 冒煙測試：渲染應用、切换分頁、点击范例、验证答案与错误处理。
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import App from '../App';

afterEach(cleanup);

describe('微積分幫手 UI', () => {
  it('渲染四个分頁', () => {
    render(<App />);
    expect(screen.getByText('微積分幫手')).toBeTruthy();
    for (const label of ['微分', '積分', '極限', '隱函數']) {
      expect(screen.getByRole('tab', { name: label })).toBeTruthy();
    }
  });

  it('点击范例芯片会计算并显示答案（微分）', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'x^2' }));
    // 答案卡片出现
    expect(screen.getByText('答案')).toBeTruthy();
    expect(screen.getByText(/解題步驟（共 \d+ 步）/)).toBeTruthy();
  });

  it('積分分頁：填上下限计算定積分', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: '積分' }));
    fireEvent.click(screen.getByRole('button', { name: '2x' }));
    expect(screen.getByText('答案')).toBeTruthy();
  });

  it('極限分頁：洛必达范例', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: '極限' }));
    fireEvent.click(screen.getByRole('button', { name: 'lim_{x->0} sin(x)/x' }));
    expect(screen.getByText('答案')).toBeTruthy();
  });

  it('隱函數分頁：圆', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: '隱函數' }));
    fireEvent.click(screen.getByRole('button', { name: 'x^2 + y^2 = 1' }));
    expect(screen.getByText('答案')).toBeTruthy();
  });

  it('非法输入显示错误框', () => {
    render(<App />);
    const input = screen.getByLabelText('微分題目') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'x^' } });
    fireEvent.click(screen.getByRole('button', { name: /計算/ }));
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('说明窗口可以打开关闭', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '使用說明' }));
    expect(screen.getByText('輸入格式')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '關閉' }));
    expect(screen.queryByText('輸入格式')).toBeNull();
  });
});
