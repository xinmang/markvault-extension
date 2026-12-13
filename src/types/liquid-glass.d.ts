import 'react';

// 上游通过这两个属性让 React 19 合并样式标签。React 18 会将它们作为普通属性保留。
declare module 'react' {
  interface StyleHTMLAttributes<T> {
    href?: 'liquid-glass';
    precedence?: 'default';
  }
}
