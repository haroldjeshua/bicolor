"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
	BookmarkSimpleIcon,
	CopySimpleIcon,
	ImageIcon,
	UploadSimpleIcon,
	XIcon,
} from "@phosphor-icons/react";
import { sileo } from "sileo";
import {
	extractDominantColors,
	sampleAt,
	type DominantColor,
} from "@/lib/image-color";
import { findClosestNamedColor } from "@/lib/color";
import { saveItem } from "@/lib/storage";

/** Dispatch on `window` to open the image file dialog from a keybind. */
export const OPEN_IMAGE_PICKER_EVENT = "bicolor:open-image-picker";

const MAX_DIMENSION = 512;
const MAX_FILE_BYTES = 20_000_000;
const LOUPE_SIZE = 112;
const LOUPE_SOURCE = 21;

interface Sample {
	hex: string;
	xPct: number | null;
	yPct: number | null;
}

interface PixelData {
	data: Uint8ClampedArray;
	width: number;
	height: number;
}

export default function ImageSampler({ onPick }: { onPick: (hex: string) => void }) {
	const fileRef = useRef<HTMLInputElement>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const pixelsRef = useRef<PixelData | null>(null);
	const loupeRef = useRef<HTMLCanvasElement>(null);
	const srcRef = useRef<string | null>(null);

	const [src, setSrc] = useState<string | null>(null);
	const [name, setName] = useState("");
	const [dragging, setDragging] = useState(false);
	const [samples, setSamples] = useState<Sample[]>([]);
	const [dominant, setDominant] = useState<DominantColor[]>([]);
	const [hover, setHover] = useState<{ x: number; y: number; hex: string } | null>(null);

	useEffect(() => {
		return () => {
			if (srcRef.current) URL.revokeObjectURL(srcRef.current);
		};
	}, []);

	const loadFile = useCallback(async (file: File) => {
		if (!file.type.startsWith("image/")) {
			sileo.error({ title: "That file is not an image" });
			return;
		}
		if (file.size > MAX_FILE_BYTES) {
			sileo.error({ title: "Image is larger than 20 MB" });
			return;
		}

		if (srcRef.current) URL.revokeObjectURL(srcRef.current);
		const url = URL.createObjectURL(file);
		srcRef.current = url;

		const img = new Image();
		img.onload = () => {
			try {
				const scale = Math.min(1, MAX_DIMENSION / Math.max(img.naturalWidth, img.naturalHeight));
				const width = Math.max(1, Math.round(img.naturalWidth * scale));
				const height = Math.max(1, Math.round(img.naturalHeight * scale));

				const canvas = document.createElement("canvas");
				canvas.width = width;
				canvas.height = height;
				const ctx = canvas.getContext("2d", { willReadFrequently: true });
				if (!ctx) return;
				ctx.drawImage(img, 0, 0, width, height);

				const imageData = ctx.getImageData(0, 0, width, height);
				canvasRef.current = canvas;
				pixelsRef.current = { data: imageData.data, width, height };

				setSrc(url);
				setName(file.name || "image");
				setSamples([]);
				setHover(null);
				setDominant(extractDominantColors(imageData.data, width, height, 6));
			} catch {
				sileo.error({ title: "Could not read that image" });
			}
		};
		img.onerror = () => sileo.error({ title: "Could not read that image" });
		img.src = url;
	}, []);

	// Paste an image anywhere on the page (unless typing in a field).
	useEffect(() => {
		const onPaste = (e: ClipboardEvent) => {
			const target = e.target as HTMLElement | null;
			if (
				target &&
				(target.tagName === "INPUT" ||
					target.tagName === "TEXTAREA" ||
					target.tagName === "SELECT" ||
					target.isContentEditable)
			) {
				return;
			}
			const item = [...(e.clipboardData?.items ?? [])].find((i) =>
				i.type.startsWith("image/"),
			);
			const file = item?.getAsFile();
			if (file) {
				e.preventDefault();
				void loadFile(file);
			}
		};
		window.addEventListener("paste", onPaste);
		return () => window.removeEventListener("paste", onPaste);
	}, [loadFile]);

	useEffect(() => {
		const open = () => fileRef.current?.click();
		window.addEventListener(OPEN_IMAGE_PICKER_EVENT, open);
		return () => window.removeEventListener(OPEN_IMAGE_PICKER_EVENT, open);
	}, []);

	// Zoom loupe: magnify the neighborhood around the hovered pixel.
	useEffect(() => {
		const loupe = loupeRef.current;
		const source = canvasRef.current;
		if (!loupe || !source) return;

		const ctx = loupe.getContext("2d");
		if (!ctx) return;
		ctx.clearRect(0, 0, LOUPE_SIZE, LOUPE_SIZE);
		if (!hover) return;

		ctx.imageSmoothingEnabled = false;
		const sourceSize = Math.min(LOUPE_SOURCE, source.width, source.height);
		const sx = Math.min(Math.max(hover.x - Math.floor(sourceSize / 2), 0), source.width - sourceSize);
		const sy = Math.min(Math.max(hover.y - Math.floor(sourceSize / 2), 0), source.height - sourceSize);
		ctx.drawImage(source, sx, sy, sourceSize, sourceSize, 0, 0, LOUPE_SIZE, LOUPE_SIZE);

		const center = LOUPE_SIZE / 2;
		ctx.strokeStyle = "rgba(255,255,255,0.9)";
		ctx.lineWidth = 1;
		ctx.beginPath();
		ctx.moveTo(center - 8, center);
		ctx.lineTo(center + 8, center);
		ctx.moveTo(center, center - 8);
		ctx.lineTo(center, center + 8);
		ctx.stroke();
	}, [hover, src]);

	const pixelFromEvent = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
		const pixels = pixelsRef.current;
		if (!pixels) return null;
		const rect = e.currentTarget.getBoundingClientRect();
		if (!rect.width || !rect.height) return null;

		const x = Math.floor(((e.clientX - rect.left) / rect.width) * pixels.width);
		const y = Math.floor(((e.clientY - rect.top) / rect.height) * pixels.height);
		return {
			x: Math.min(pixels.width - 1, Math.max(0, x)),
			y: Math.min(pixels.height - 1, Math.max(0, y)),
			xPct: ((e.clientX - rect.left) / rect.width) * 100,
			yPct: ((e.clientY - rect.top) / rect.height) * 100,
		};
	}, []);

	const addSample = useCallback(
		(hex: string, xPct: number | null, yPct: number | null, addOnly: boolean) => {
			setSamples((prev) =>
				prev.some((s) => s.hex === hex) ? prev : [...prev, { hex, xPct, yPct }],
			);
			if (!addOnly) onPick(hex);
		},
		[onPick],
	);

	const handleRemoveImage = useCallback(() => {
		if (srcRef.current) URL.revokeObjectURL(srcRef.current);
		srcRef.current = null;
		pixelsRef.current = null;
		canvasRef.current = null;
		setSrc(null);
		setName("");
		setSamples([]);
		setDominant([]);
		setHover(null);
	}, []);

	const handleSaveAll = useCallback(() => {
		for (const sample of samples) {
			saveItem({
				type: "color",
				label: name || "image sample",
				url: `/picker?color=${encodeURIComponent(sample.hex)}`,
				value: sample.hex,
				model: "hex",
			});
		}
		sileo.success({
			title: `Saved ${samples.length} color${samples.length === 1 ? "" : "s"}`,
			icon: <BookmarkSimpleIcon size={16} />,
			description: name || undefined,
		});
	}, [samples, name]);

	const handleCopy = useCallback(async (hex: string) => {
		try {
			await navigator.clipboard.writeText(hex);
			sileo.success({ title: "Copied", description: hex });
		} catch {}
	}, []);

	return (
		<div
			className="flex w-full flex-col gap-3"
			onDragOver={(e) => {
				e.preventDefault();
				setDragging(true);
			}}
			onDragLeave={() => setDragging(false)}
			onDrop={(e) => {
				e.preventDefault();
				setDragging(false);
				const file = e.dataTransfer.files?.[0];
				if (file) void loadFile(file);
			}}
		>
			<input
				ref={fileRef}
				type="file"
				accept="image/*"
				className="hidden"
				aria-hidden="true"
				tabIndex={-1}
				onChange={(e) => {
					const file = e.target.files?.[0];
					e.target.value = "";
					if (file) void loadFile(file);
				}}
			/>

			<div className="flex items-center gap-2">
				<span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
					From image
				</span>
				<span className="h-px flex-1 bg-border/60" aria-hidden="true" />
				{src && (
					<>
						<button
							type="button"
							onClick={() => fileRef.current?.click()}
							className="cursor-pointer font-mono text-[10px] uppercase tracking-wider text-muted-foreground transition-colors hover:text-foreground"
						>
							Replace
						</button>
						<button
							type="button"
							onClick={handleRemoveImage}
							aria-label="Remove image"
							className="cursor-pointer text-muted-foreground transition-colors hover:text-foreground"
						>
							<XIcon size={12} />
						</button>
					</>
				)}
			</div>

			{!src ? (
				<button
					type="button"
					onClick={() => fileRef.current?.click()}
					aria-label="Upload an image to sample colors from"
					className={`flex w-full cursor-pointer flex-col items-center gap-2 border border-dashed px-4 py-8 text-center transition-colors ${
						dragging
							? "border-foreground bg-muted/40"
							: "border-border hover:border-muted-foreground/50"
					}`}
				>
					<span className="flex items-center gap-2 text-sm text-foreground">
						<ImageIcon size={16} className="text-muted-foreground" />
						Drop an image, paste, or click to browse
					</span>
					<span className="max-w-xs font-mono text-[10px] leading-relaxed text-muted-foreground/60">
						Click anywhere on the image to sample it — shift-click to collect
						multiple colors without switching. Stays in your browser.
					</span>
				</button>
			) : (
				<>
					<div className="flex items-center gap-2 font-mono text-[10px] text-muted-foreground/70">
						<UploadSimpleIcon size={12} className="shrink-0" />
						<span className="min-w-0 flex-1 truncate">{name}</span>
						{hover && <span className="tabular-nums">{hover.hex}</span>}
					</div>

					<div
						className="relative w-full cursor-crosshair overflow-hidden border border-border/60"
						role="img"
						aria-label={`Image ${name}. Click to sample a color, shift-click to add to the tray.`}
						onMouseMove={(e) => {
							const pos = pixelFromEvent(e);
							const pixels = pixelsRef.current;
							if (!pos || !pixels) return;
							const hex = sampleAt(pixels.data, pixels.width, pixels.height, pos.x, pos.y, 1);
							setHover(hex ? { x: pos.x, y: pos.y, hex } : null);
						}}
						onMouseLeave={() => setHover(null)}
						onClick={(e) => {
							const pos = pixelFromEvent(e);
							const pixels = pixelsRef.current;
							if (!pos || !pixels) return;
							const hex = sampleAt(pixels.data, pixels.width, pixels.height, pos.x, pos.y, 1);
							if (hex) addSample(hex, pos.xPct, pos.yPct, e.shiftKey);
						}}
					>
						{/* eslint-disable-next-line @next/next/no-img-element */}
						<img src={src} alt="" className="block h-auto w-full select-none" draggable={false} />
						{samples
							.filter((s) => s.xPct !== null && s.yPct !== null)
							.map((s) => (
								<span
									key={s.hex}
									aria-hidden="true"
									className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow ring-1 ring-black/40"
									style={{ left: `${s.xPct}%`, top: `${s.yPct}%`, background: s.hex }}
								/>
							))}
						<canvas
							ref={loupeRef}
							width={LOUPE_SIZE}
							height={LOUPE_SIZE}
							aria-hidden="true"
							className="pointer-events-none absolute top-2 right-2 hidden border border-border/60 bg-background shadow sm:block"
						/>
					</div>

					{dominant.length > 0 && (
						<div className="flex flex-col gap-1.5">
							<div
								className="flex h-8 w-full overflow-hidden border border-border/60"
								role="group"
								aria-label="Dominant colors in image"
							>
								{dominant.map((c) => (
									<button
										key={c.hex}
										type="button"
										title={`${c.hex} · ${c.coverage.toFixed(0)}%`}
										aria-label={`Pick dominant color ${c.hex}, ${c.coverage.toFixed(0)} percent coverage`}
										onClick={() => addSample(c.hex, null, null, false)}
										className="h-full cursor-pointer"
										style={{ background: c.hex, flexGrow: Math.max(c.coverage, 0.5), flexBasis: 0 }}
									/>
								))}
							</div>
							<div className="flex flex-wrap gap-x-3 gap-y-1">
								{dominant.map((c) => (
									<button
										key={c.hex}
										type="button"
										onClick={() => addSample(c.hex, null, null, false)}
										className="cursor-pointer font-mono text-[10px] text-muted-foreground tabular-nums transition-colors hover:text-foreground"
									>
										{c.hex} · {c.coverage.toFixed(0)}%
									</button>
								))}
							</div>
						</div>
					)}
				</>
			)}

			{samples.length > 0 && (
				<div className="flex flex-col gap-2">
					<div className="flex items-center gap-3">
						<span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
							Sampled ({samples.length})
						</span>
						<button
							type="button"
							onClick={handleSaveAll}
							className="ml-auto flex cursor-pointer items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground transition-colors hover:text-foreground"
						>
							<BookmarkSimpleIcon size={12} />
							Save all
						</button>
						<button
							type="button"
							onClick={() => setSamples([])}
							className="cursor-pointer font-mono text-[10px] uppercase tracking-wider text-muted-foreground transition-colors hover:text-foreground"
						>
							Clear
						</button>
					</div>
					<div className="flex flex-wrap gap-2">
						{samples.map((s) => {
							const nearest = findClosestNamedColor(s.hex)?.name;
							return (
								<div
									key={s.hex}
									className="flex items-center gap-2 border border-border/60 py-1 pr-1 pl-1"
								>
									<button
										type="button"
										onClick={() => onPick(s.hex)}
										aria-label={`Pick sampled color ${s.hex}`}
										className="flex cursor-pointer items-center gap-2"
									>
										<span
											className="size-6 shrink-0 border border-border/60"
											style={{ background: s.hex }}
										/>
										<span className="flex flex-col items-start leading-tight">
											<span className="font-mono text-[11px] text-foreground">{s.hex}</span>
											{nearest && (
												<span className="font-mono text-[9px] text-muted-foreground/60">
													≈ {nearest}
												</span>
											)}
										</span>
									</button>
									<button
										type="button"
										onClick={() => void handleCopy(s.hex)}
										aria-label={`Copy ${s.hex}`}
										className="cursor-pointer p-1 text-muted-foreground/60 transition-colors hover:text-foreground"
									>
										<CopySimpleIcon size={12} />
									</button>
									<button
										type="button"
										onClick={() => setSamples((prev) => prev.filter((x) => x.hex !== s.hex))}
										aria-label={`Remove ${s.hex} from tray`}
										className="cursor-pointer p-1 text-muted-foreground/60 transition-colors hover:text-foreground"
									>
										<XIcon size={12} />
									</button>
								</div>
							);
						})}
					</div>
				</div>
			)}

			<p className="font-mono text-[10px] leading-relaxed text-muted-foreground/50">
				<span className="text-muted-foreground/80">i</span> image ·{" "}
				<span className="text-muted-foreground/80">e</span> eyedropper ·{" "}
				<span className="text-muted-foreground/80">c</span> copy ·{" "}
				<span className="text-muted-foreground/80">s</span> save ·{" "}
				<span className="text-muted-foreground/80">r</span> reset — click image to
				sample, shift-click to collect
			</p>
		</div>
	);
}
