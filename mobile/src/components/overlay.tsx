import { X } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { createContext, Fragment, use, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AccessibilityInfo,
  Animated,
  BackHandler,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '../lib/theme'
import { Button, IconButton, T } from './ui'

// Bottom sheets, confirmations and toasts are drawn in one layer above the navigator rather
// than in native modals. One layer means a toast or a confirmation can always appear above
// an open sheet, on Android, iOS and web alike.

interface ConfirmOptions {
  title: string
  message?: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
}

interface ToastOptions {
  kind: 'success' | 'error' | 'info'
  message: string
  action?: { label: string; onPress: () => void }
}

interface OverlayApi {
  mount: (id: string, node: ReactNode) => void
  unmount: (id: string) => void
  confirm: (options: ConfirmOptions) => Promise<boolean>
  toast: (options: ToastOptions) => void
}

const OverlayContext = createContext<OverlayApi | null>(null)

function useOverlay() {
  const context = use(OverlayContext)
  if (!context) throw new Error('Overlays must be used inside OverlayHost')
  return context
}

/** Asks before something destructive; resolves to whether the user confirmed. */
export const useConfirm = () => useOverlay().confirm

/** Short feedback at the bottom of the screen: `toast.success(...)`, `toast.error(...)`. */
export function useToast() {
  const { toast } = useOverlay()
  return useMemo(
    () => ({
      success: (message: string, action?: ToastOptions['action']) => toast({ kind: 'success', message, action }),
      error: (message: string) => toast({ kind: 'error', message }),
      info: (message: string) => toast({ kind: 'info', message }),
    }),
    [toast],
  )
}

/** Runs `onBack` instead of leaving the screen while `active`. Android only; a no-op elsewhere. */
export function useBackHandler(active: boolean, onBack: () => void) {
  const handler = useRef(onBack)
  useEffect(() => {
    handler.current = onBack
  })
  useEffect(() => {
    if (!active) return
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      handler.current()
      return true
    })
    return () => subscription.remove()
  }, [active])
}

/** Slides and fades its content in; instant when the user asked the system for less motion. */
function Appear({ from, shrink, children }: { from: number; shrink?: boolean; children: ReactNode }) {
  const [progress] = useState(() => new Animated.Value(0))
  useEffect(() => {
    let cancelled = false
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled) return
      Animated.timing(progress, { toValue: 1, duration: reduce ? 0 : 180, useNativeDriver: true }).start()
    })
    return () => {
      cancelled = true
    }
  }, [progress])
  return (
    <Animated.View
      style={{
        flexShrink: shrink ? 1 : 0,
        opacity: progress,
        transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  )
}

const TOAST_MS = 4000
const TOAST_WITH_ACTION_MS = 7000

export function OverlayHost({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const { c, r } = useTheme()
  const insets = useSafeAreaInsets()
  const [nodes, setNodes] = useState<ReadonlyMap<string, ReactNode>>(new Map())
  const [confirmState, setConfirmState] = useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null)
  const [toastState, setToastState] = useState<(ToastOptions & { id: number }) | null>(null)

  const mount = useCallback((id: string, node: ReactNode) => setNodes((prev) => new Map(prev).set(id, node)), [])
  const unmount = useCallback(
    (id: string) =>
      setNodes((prev) => {
        if (!prev.has(id)) return prev
        const next = new Map(prev)
        next.delete(id)
        return next
      }),
    [],
  )
  const confirm = useCallback(
    (options: ConfirmOptions) => new Promise<boolean>((resolve) => setConfirmState({ ...options, resolve })),
    [],
  )
  const toast = useCallback((options: ToastOptions) => setToastState({ ...options, id: Date.now() }), [])
  const api = useMemo(() => ({ mount, unmount, confirm, toast }), [mount, unmount, confirm, toast])

  useEffect(() => {
    if (!toastState) return
    const timer = setTimeout(() => setToastState(null), toastState.action ? TOAST_WITH_ACTION_MS : TOAST_MS)
    return () => clearTimeout(timer)
  }, [toastState])

  const answer = (ok: boolean) => {
    confirmState?.resolve(ok)
    setConfirmState(null)
  }
  useBackHandler(confirmState !== null, () => answer(false))

  return (
    <OverlayContext value={api}>
      <View style={styles.fill}>
        {children}
        {[...nodes].map(([id, node]) => (
          <Fragment key={id}>{node}</Fragment>
        ))}

        {confirmState && (
          <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: c.scrim }]} accessibilityViewIsModal>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => answer(false)} accessible={false} />
            <View
              accessibilityRole="alert"
              style={{
                width: '100%',
                maxWidth: 420,
                gap: 8,
                padding: 20,
                backgroundColor: c.pop,
                borderColor: c.line,
                borderWidth: 1,
                borderRadius: r.card,
              }}
            >
              <T size="lg" weight="700">
                {confirmState.title}
              </T>
              {confirmState.message && <T color="muted">{confirmState.message}</T>}
              <View style={styles.actions}>
                <Button style={styles.grow} onPress={() => answer(false)}>
                  {confirmState.cancelLabel ?? t('common.cancel')}
                </Button>
                <Button style={styles.grow} variant={confirmState.danger ? 'danger' : 'primary'} onPress={() => answer(true)}>
                  {confirmState.confirmLabel ?? t('common.confirm')}
                </Button>
              </View>
            </View>
          </View>
        )}

        {toastState && (
          <View pointerEvents="box-none" style={[styles.toastLayer, { bottom: insets.bottom + 88 }]}>
            <Appear key={toastState.id} from={12}>
              <View
                accessibilityRole="alert"
                accessibilityLiveRegion={toastState.kind === 'error' ? 'assertive' : 'polite'}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingVertical: 12,
                  paddingHorizontal: 16,
                  backgroundColor: c.fg,
                  borderRadius: r.control,
                  borderLeftWidth: 4,
                  borderLeftColor: toastState.kind === 'error' ? c.expense : toastState.kind === 'success' ? c.income : c.muted,
                }}
              >
                <T color="bg" size="sm" weight="500" style={styles.grow}>
                  {toastState.message}
                </T>
                {toastState.action && (
                  <Pressable
                    accessibilityRole="button"
                    hitSlop={12}
                    onPress={() => {
                      toastState.action?.onPress()
                      setToastState(null)
                    }}
                  >
                    <T color="bg" size="sm" weight="700" style={styles.underline}>
                      {toastState.action.label}
                    </T>
                  </Pressable>
                )}
              </View>
            </Appear>
          </View>
        )}
      </View>
    </OverlayContext>
  )
}

interface SheetProps {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  /** Buttons pinned under the scrolling content, so they stay reachable with the keyboard open */
  footer?: ReactNode
}

/**
 * A bottom sheet: the mobile form of the web app's dialogs. Its content is drawn in the overlay
 * layer, outside the screen that declares it, so navigate from inside it with the `router`
 * object from expo-router rather than with hooks that need the navigation context.
 */
export function Sheet({ open, onClose, title, children, footer }: SheetProps) {
  const id = useId()
  const { mount, unmount } = useOverlay()
  const { t } = useTranslation()
  const { c, r } = useTheme()
  const insets = useSafeAreaInsets()

  useBackHandler(open, onClose)
  useEffect(() => () => unmount(id), [id, unmount])
  useEffect(() => {
    if (!open) {
      unmount(id)
      return
    }
    mount(
      id,
      <KeyboardAvoidingView behavior="padding" style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} accessibilityViewIsModal>
        <Pressable style={[styles.grow, { minHeight: insets.top + 48 }]} onPress={onClose} accessible={false} />
        <Appear from={40} shrink>
          <View
            style={{
              flexShrink: 1,
              backgroundColor: c.pop,
              borderTopLeftRadius: r.sheet,
              borderTopRightRadius: r.sheet,
              borderColor: c.line,
              borderWidth: 1,
              borderBottomWidth: 0,
              paddingBottom: insets.bottom + 12,
            }}
          >
            <View style={styles.sheetHeader}>
              <T size="lg" weight="700" style={styles.grow} accessibilityRole="header">
                {title}
              </T>
              <IconButton label={t('common.close')} onPress={onClose}>
                <X size={22} color={c.fg} />
              </IconButton>
            </View>
            <ScrollView
              style={styles.sheetScroll}
              contentContainerStyle={styles.sheetContent}
              keyboardShouldPersistTaps="handled"
            >
              {children}
            </ScrollView>
            {footer && <View style={styles.sheetFooter}>{footer}</View>}
          </View>
        </Appear>
      </KeyboardAvoidingView>,
    )
  })
  return null
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  actions: { flexDirection: 'row', gap: 12, marginTop: 12 },
  underline: { textDecorationLine: 'underline' },
  toastLayer: { position: 'absolute', left: 16, right: 16 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 8, paddingTop: 8 },
  // Leaves room above the sheet so the screen behind stays visible and tappable to close.
  sheetScroll: { flexShrink: 1, maxHeight: 560 },
  sheetContent: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12, gap: 16 },
  sheetFooter: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, paddingTop: 12 },
})
