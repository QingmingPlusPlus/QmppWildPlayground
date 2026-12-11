# pix-map-utils

将 AI 生成的「伪像素图」（多个相同或近似颜色像素组成一个大像素块、且常带有小数网格步长或边缘抗锯齿噪点）还原为严格 **1:1 像素对应** 的无损 PNG 像素图。支持手动指定网格对应关系与基于边缘梯度 FFT 的自动网格探测。

## 目录结构

```text
pix-map-utils/
├── pix_map_utils/
│   ├── __init__.py       # 对外导出统一 API
│   ├── __main__.py       # 支持 python -m pix_map_utils
│   ├── grid.py           # 参数解析、GridSpec 求解、中心采样框计算
│   ├── detect.py         # 边缘梯度 FFT + 梳状评分自动网格探测
│   ├── sampler.py        # median/mean/center/mode 取色、RGBA 保真与网格校验图
│   └── cli.py            # 文件读写与命令行入口
├── tests/
│   ├── __init__.py
│   └── test_pix_map.py
├── .gitignore
├── pyproject.toml
└── README.md
```

## 依赖

- Python 3.11+
- `numpy`、`Pillow`

## 用法

### 1. 手动指定映射关系

```powershell
# 按目标像素图尺寸（默认输出到同目录 <原名>_pixel.png）
python -m pix_map_utils input.jpg --target 96
python -m pix_map_utils input.jpg output.png --target 96x64

# 按单格原图像素数（支持小数，除不尽时向下取整保留完整格子）
python -m pix_map_utils input.jpg --cell 21.3333

# 手动微调网格起点偏移 X,Y
python -m pix_map_utils input.jpg --cell 21.3333 --offset 2,1
```

### 2. 自动探测网格

```powershell
# 仅探测并输出候选网格参数与建议命令
python -m pix_map_utils input.jpg --detect

# 自动探测并直接导出 1:1 像素图
python -m pix_map_utils input.jpg --auto
```

### 3. 取色策略与网格校验图

- `--method`：`median`（默认，中心区域中位数，抗边缘模糊与压缩噪点）、`mean`（中心均值）、`center`（中心单像素）、`mode`（5-bit 聚簇主色中位数）。
- `--margin`：忽略每格四边的比例，默认 `0.25`（取中心 50% 核心区域），范围 `[0.0, 0.5)`。
- `--grid-overlay [PATH]`：输出叠加网格线、丢弃边界蒙版与采样框的校验图（不传路径时默认保存为 `<output_stem>_grid.png`）。

```powershell
python -m pix_map_utils input.jpg output.png --target 96 --method mode --margin 0.25 --grid-overlay
```

如通过 `pip install -e .` 安装，可直接使用 `pix-map` 命令。

### 4. 作为 Python 模块调用

```python
from pix_map_utils import detect_image_file, pixelize_image_file

report = detect_image_file("input.jpg")
out_path, stats = pixelize_image_file("input.jpg", "output.png", target_size=(96, 96))
```

### 5. 运行测试

```powershell
python -m unittest discover -s tests -v
```
