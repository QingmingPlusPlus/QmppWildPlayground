# color-map-utils

将 [palettes/aap-splendor128.txt](palettes/aap-splendor128.txt) 的 128 个 ARGB 颜色转换为 OKLab `(L, a, b)`，并提供按 **OKLab 欧氏距离** 精确映射图像像素的命令行工具与 Python 包。

## 目录结构

```text
color-map-utils/
├── color_map_utils/
│   ├── __init__.py       # 对外导出统一 API
│   ├── __main__.py       # 支持 python -m color_map_utils
│   ├── oklab.py          # sRGB -> OKLab 转换与色表解析
│   ├── palette_data.py   # 自动生成的 128 色内嵌常量
│   └── mapper.py         # 去重 + 分块 BLAS 最近色映射与 CLI
├── palettes/
│   └── aap-splendor128.txt
├── scripts/
│   └── argb_to_oklab.py  # 从 palettes/ 重新生成 palette_data.py
├── tests/
│   ├── __init__.py
│   └── test_color_map.py
├── .gitignore
├── pyproject.toml
└── README.md
```

## 依赖

- Python 3.11+（`math.cbrt`）
- `numpy`、`Pillow`

## 用法

### 1. 重新生成色表数据

```powershell
python scripts/argb_to_oklab.py
```

### 2. 命令行映射图片

```powershell
# 输出到同目录 <原名>_mapped.png
python -m color_map_utils input.png

# 指定输出路径
python -m color_map_utils input.png output.png
```

如通过 `pip install -e .` 安装，也可直接使用 `color-map input.png [output.png]`。

### 3. 作为 Python 模块调用

```python
from color_map_utils import map_image_file, map_rgb_array, map_rgba_array

out_path, stats = map_image_file("input.png", "output.png")
```

### 4. 运行测试

```powershell
python -m unittest discover -s tests -v
```
