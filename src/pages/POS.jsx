import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Search, Plus, Minus, Trash2, CreditCard, Banknote, Smartphone, Receipt, RotateCcw } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { format } from 'date-fns';
import { useAuth } from '@/lib/AuthContext';
import { useSettings } from '@/hooks/useSettings';

const DISCOUNT_TYPES = [
  { value: 'none', label: 'No Discount' },
  { value: 'senior', label: 'Senior Citizen (20%)' },
  { value: 'pwd', label: 'PWD (20%)' },
  { value: 'promotional', label: 'Promotional' },
];

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash', icon: Banknote },
  { value: 'gcash', label: 'GCash', icon: Smartphone },
  { value: 'maya', label: 'Maya', icon: Smartphone },
  { value: 'card', label: 'Card', icon: CreditCard },
  { value: 'bank_transfer', label: 'Bank Transfer', icon: CreditCard },
];

export default function POS() {
  const [cart, setCart] = useState([]);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [discountType, setDiscountType] = useState('none');
  const [promoDiscount, setPromoDiscount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [amountTendered, setAmountTendered] = useState('');
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [showReceipt, setShowReceipt] = useState(false);
  const [lastTransaction, setLastTransaction] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const checkoutRef = useRef(null);
  const { toast } = useToast();
  const { user } = useAuth();
  const operationalBranchId = user?.operational_branch_id || '';
  const { settings } = useSettings();

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 639px)');
    const closeOnDesktop = () => {
      if (!mediaQuery.matches) setMobileCartOpen(false);
    };
    mediaQuery.addEventListener('change', closeOnDesktop);
    return () => mediaQuery.removeEventListener('change', closeOnDesktop);
  }, []);

  const { data: products = [] } = useQuery({
    queryKey: ['products_pos'],
    queryFn: () => api.entities.Product.filter({ status: 'active' }),
  });

  const categories = ['all', 'bread', 'cake', 'pastry', 'beverage', 'bundle'];

  const operationalProducts = products.filter(product => !['admin','owner'].includes(user?.role) || Boolean(operationalBranchId && (!product.branch_id || product.branch_id === operationalBranchId)));
  const filteredProducts = operationalProducts.filter(p => {
    const matchSearch = p.name.toLowerCase().includes(search.toLowerCase());
    const matchCat = selectedCategory === 'all' || p.category === selectedCategory;
    return matchSearch && matchCat;
  });

  const addToCart = (product) => {
    setCart(prev => {
      const existing = prev.find(i => i.product_id === product.id);
      if (existing) return prev.map(i => {
        if (i.product_id !== product.id) return i;
        const quantity = i.quantity + 1;
        return { ...i, quantity, subtotal: quantity * i.unit_price };
      });
      return [...prev, { product_id: product.id, product_name: product.name, unit_price: product.selling_price, quantity: 1, discount_amount: 0, subtotal: product.selling_price }];
    });
  };

  const updateQty = (productId, delta) => {
    setCart(prev => prev.map(i => {
      if (i.product_id !== productId) return i;
      const newQty = Math.max(0, i.quantity + delta);
      return newQty === 0 ? null : { ...i, quantity: newQty, subtotal: newQty * i.unit_price };
    }).filter(Boolean));
  };

  const removeItem = (productId) => setCart(prev => prev.filter(i => i.product_id !== productId));

  const subtotal = cart.reduce((sum, i) => sum + i.subtotal, 0);
  const discountRate = discountType === 'senior' || discountType === 'pwd' ? 0.20 : discountType === 'promotional' ? promoDiscount / 100 : 0;
  const discountAmount = subtotal * discountRate;
  const taxRate = Number(settings?.tax_rate ?? 12);
  const tax = (subtotal - discountAmount) * (taxRate / 100);
  const total = subtotal - discountAmount + tax;
  const change = parseFloat(amountTendered || '0') - total;

  const handleCheckout = async () => {
    if (isSubmitting) return;
    if (cart.length === 0) return toast({ title: 'Cart is empty', variant: 'destructive' });
    if (paymentMethod === 'cash' && parseFloat(amountTendered || '0') < total) {
      return toast({ title: 'Insufficient payment', variant: 'destructive' });
    }

    if (!checkoutRef.current) {
      checkoutRef.current = {
        idempotencyKey: globalThis.crypto?.randomUUID?.() || `POS-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        transactionNumber: `TXN-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      };
    }
    setIsSubmitting(true);
    const txn = {
      branch_id: operationalBranchId,
      branch_name: user?.branch_name || '',
      transaction_number: checkoutRef.current.transactionNumber,
      idempotency_key: checkoutRef.current.idempotencyKey,
      cashier_id: user?.id,
      cashier_name: user?.full_name || user?.username || '',
      items: cart,
      subtotal,
      discount_amount: discountAmount,
      discount_type: discountType,
      promo_discount: discountType === 'promotional' ? promoDiscount : 0,
      tax_amount: tax,
      total_amount: total,
      payment_method: paymentMethod,
      amount_tendered: parseFloat(amountTendered || String(total)),
      change_amount: Math.max(0, change),
      status: 'completed',
      transaction_date: format(new Date(), 'yyyy-MM-dd'),
      transaction_time: format(new Date(), 'HH:mm:ss'),
      loyalty_points_earned: Math.floor(total / 100),
    };

    let saved;
    try {
      saved = await api.entities.SaleTransaction.create(txn);
    } catch (error) {
      toast({ title: 'Sale could not be completed', description: error.message, variant: 'destructive' });
      return;
    } finally {
      setIsSubmitting(false);
    }
    checkoutRef.current = null;
    setLastTransaction(saved);
    setShowReceipt(true);
    setCart([]);
    setAmountTendered('');
    setDiscountType('none');
    setMobileCartOpen(false);
    toast({ title: 'Transaction complete!', description: `₱${total.toFixed(2)} received` });
  };

  return (
    <div className="flex h-full max-[639px]:min-h-0 max-[639px]:flex-col">
      {/* Product Grid */}
      <div className="flex-1 flex flex-col overflow-hidden border-r border-border max-[639px]:min-h-0 max-[639px]:border-r-0">
        {!operationalBranchId && ['admin','owner','manager','cashier','production_staff'].includes(user?.role) && <div role="alert" className="px-4 py-2 border-b bg-amber-50 text-xs text-amber-900">This account has no valid operational bakery assignment. POS is unavailable until it is provisioned.</div>}
        {/* Search + Filter */}
        <div className="p-4 border-b border-border bg-card space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Search products..." className="pl-9" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {categories.map(cat => (
              <Button key={cat} size="sm" variant={selectedCategory === cat ? 'default' : 'outline'}
                className="shrink-0 capitalize text-xs h-7 px-3 max-[639px]:h-11"
                onClick={() => setSelectedCategory(cat)}>
                {cat}
              </Button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground sm:hidden">Tap a product to add one; use +/− to change quantity.</p>
        </div>

        {/* Grid */}
        <div className="flex-1 overflow-y-auto p-4">
          {filteredProducts.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
              <p className="text-sm">No products found</p>
              <p className="text-xs mt-1">Add products in the Inventory module</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
              {filteredProducts.map(product => (
                <button key={product.id} onClick={() => addToCart(product)}
                  className="bg-card border border-border rounded-xl p-3 text-left hover:border-primary hover:shadow-md transition-all group max-[639px]:min-h-11">
                  <div className="w-full aspect-square bg-primary/5 rounded-lg mb-2 flex items-center justify-center">
                    <span className="text-2xl">🍞</span>
                  </div>
                  <p className="text-xs font-semibold text-foreground line-clamp-2 group-hover:text-primary transition-colors">{product.name}</p>
                  <p className="text-sm font-bold text-primary mt-1">₱{product.selling_price?.toFixed(2)}</p>
                  <Badge variant="outline" className="mt-1 text-[10px] capitalize">{product.category}</Badge>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="shrink-0 border-t border-border bg-card p-3 sm:hidden">
        <Button className="h-12 w-full" onClick={() => setMobileCartOpen(true)}>
          <Receipt className="h-4 w-4" />
          View order · {cart.length} item(s) · ₱{total.toFixed(2)}
        </Button>
      </div>

      {/* Order Panel */}
      <div className="hidden w-80 xl:w-96 flex-col bg-card overflow-hidden sm:flex">
        <div className="p-4 border-b border-border">
          <h2 className="font-sora font-semibold text-sm">Current Order</h2>
          <p className="text-xs text-muted-foreground">{cart.length} item(s)</p>
        </div>

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {cart.length === 0 ? (
            <p className="text-center text-xs text-muted-foreground py-8">Add items to start</p>
          ) : cart.map(item => (
            <div key={item.product_id} className="flex items-center gap-2 p-2 bg-secondary/50 rounded-lg">
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium truncate">{item.product_name}</p>
                <p className="text-xs text-primary font-bold">₱{item.unit_price.toFixed(2)}</p>
              </div>
              <div className="flex items-center gap-1">
                <button onClick={() => updateQty(item.product_id, -1)} className="w-6 h-6 rounded border border-border flex items-center justify-center hover:bg-muted">
                  <Minus className="w-3 h-3" />
                </button>
                <span className="text-xs font-semibold w-6 text-center">{item.quantity}</span>
                <button onClick={() => updateQty(item.product_id, 1)} className="w-6 h-6 rounded border border-border flex items-center justify-center hover:bg-muted">
                  <Plus className="w-3 h-3" />
                </button>
              </div>
              <p className="text-xs font-bold w-14 text-right">₱{item.subtotal.toFixed(2)}</p>
              <button onClick={() => removeItem(item.product_id)} className="text-destructive hover:text-destructive/80">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>

        {/* Summary */}
        <div className="p-4 border-t border-border space-y-3">
          {/* Discount */}
          <Select value={discountType} onValueChange={setDiscountType}>
            <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              {DISCOUNT_TYPES.map(d => <SelectItem key={d.value} value={d.value} className="text-xs">{d.label}</SelectItem>)}
            </SelectContent>
          </Select>
          {discountType === 'promotional' && (
            <Input
              aria-label="Promotional discount percentage"
              type="number"

              min="0"
              max="100"
              step="0.01"
              placeholder="Promotional discount (%)"
              value={promoDiscount}
              onChange={e => setPromoDiscount(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
              className="h-8 text-xs"
            />
          )}

          {/* Totals */}
          <div className="space-y-1 text-xs">
            <div className="flex justify-between text-muted-foreground"><span>Subtotal</span><span>₱{subtotal.toFixed(2)}</span></div>
            {discountAmount > 0 && <div className="flex justify-between text-emerald-600"><span>Discount ({(discountRate*100).toFixed(0)}%)</span><span>-₱{discountAmount.toFixed(2)}</span></div>}
            <div className="flex justify-between text-muted-foreground"><span>VAT ({taxRate}%)</span><span>₱{tax.toFixed(2)}</span></div>
            <Separator />
            <div className="flex justify-between font-bold text-sm"><span>TOTAL</span><span className="text-primary">₱{total.toFixed(2)}</span></div>
          </div>

          {/* Payment Method */}
          <div className="grid grid-cols-3 gap-1.5">
            {PAYMENT_METHODS.slice(0, 3).map(pm => (
              <button key={pm.value} onClick={() => setPaymentMethod(pm.value)}
                className={`p-2 rounded-lg border text-xs font-medium transition-colors ${paymentMethod === pm.value ? 'bg-primary text-primary-foreground border-primary' : 'border-border hover:bg-muted'}`}>
                {pm.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {PAYMENT_METHODS.slice(3).map(pm => (
              <button key={pm.value} onClick={() => setPaymentMethod(pm.value)}
                className={`p-2 rounded-lg border text-xs font-medium transition-colors ${paymentMethod === pm.value ? 'bg-primary text-primary-foreground border-primary' : 'border-border hover:bg-muted'}`}>
                {pm.label}
              </button>
            ))}
          </div>

          {/* Cash tendered */}
          {paymentMethod === 'cash' && (
            <div className="space-y-1">
              <Input placeholder="Amount tendered" className="h-8 text-xs" type="number" value={amountTendered} onChange={e => setAmountTendered(e.target.value)} />
              {change >= 0 && amountTendered && <p className="text-xs text-emerald-600 font-medium">Change: ₱{change.toFixed(2)}</p>}
            </div>
          )}

          <Button className="w-full" size="sm" onClick={handleCheckout} disabled={!operationalBranchId || cart.length === 0 || isSubmitting}>
            <Receipt className="w-4 h-4 mr-2" /> {isSubmitting ? 'Processing Sale…' : `Complete Sale · ₱${total.toFixed(2)}`}
          </Button>
          <Button variant="outline" size="sm" className="w-full" onClick={() => setCart([])}>
            <RotateCcw className="w-3.5 h-3.5 mr-1.5" /> Clear Order
          </Button>
        </div>
      </div>

      <Sheet open={mobileCartOpen} onOpenChange={setMobileCartOpen}>
        <SheetContent
          side="bottom"
          className="max-[639px]:flex max-[639px]:h-[90dvh] max-[639px]:w-full max-[639px]:max-w-none max-[639px]:flex-col max-[639px]:overflow-y-auto max-[639px]:rounded-t-2xl max-[639px]:bg-card max-[639px]:p-4 sm:hidden [&>button]:right-3 [&>button]:top-3 [&>button]:h-11 [&>button]:w-11"
        >
          <SheetTitle className="sr-only">Current order</SheetTitle>
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="shrink-0 border-b border-border pb-3 pr-12">
              <h2 className="font-sora font-semibold">Current Order</h2>
              <p className="text-sm text-muted-foreground">{cart.length} item(s)</p>
            </div>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto py-3">
              {cart.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">Add items to start</p>
              ) : cart.map(item => (
                <div key={item.product_id} className="flex flex-wrap items-center gap-2 rounded-lg bg-secondary/50 p-2">
                  <div className="min-w-0 flex-1 basis-full">
                    <p className="truncate text-sm font-medium">{item.product_name}</p>
                    <p className="text-sm font-bold text-primary">₱{item.unit_price.toFixed(2)}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="button" aria-label={`Decrease ${item.product_name} quantity`} onClick={() => updateQty(item.product_id, -1)} className="flex h-11 w-11 shrink-0 items-center justify-center rounded border border-border text-xl font-semibold hover:bg-muted">
                      −
                    </button>
                    <span className="w-8 text-center text-sm font-semibold">{item.quantity}</span>
                    <button type="button" aria-label={`Increase ${item.product_name} quantity`} onClick={() => updateQty(item.product_id, 1)} className="flex h-11 w-11 shrink-0 items-center justify-center rounded border border-border text-xl font-semibold hover:bg-muted">
                      +
                    </button>
                  </div>
                  <p className="w-20 text-right text-sm font-bold">₱{item.subtotal.toFixed(2)}</p>
                  <button aria-label={`Remove ${item.product_name}`} onClick={() => removeItem(item.product_id)} className="flex h-11 w-11 items-center justify-center text-destructive hover:text-destructive/80">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
            <div className="shrink-0 space-y-3 border-t border-border pt-3">
              <Select value={discountType} onValueChange={setDiscountType}>
                <SelectTrigger className="h-11 text-base"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {DISCOUNT_TYPES.map(d => <SelectItem key={d.value} value={d.value}>{d.label}</SelectItem>)}
                </SelectContent>
              </Select>
              {discountType === 'promotional' && (
                <Input
                  aria-label="Promotional discount percentage"
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  placeholder="Promotional discount (%)"
                  value={promoDiscount}
                  onChange={e => setPromoDiscount(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
                  className="h-11 text-base"
                />
              )}
              <div className="space-y-1 text-sm">
                <div className="flex justify-between text-muted-foreground"><span>Subtotal</span><span>₱{subtotal.toFixed(2)}</span></div>
                {discountAmount > 0 && <div className="flex justify-between text-emerald-600"><span>Discount ({(discountRate*100).toFixed(0)}%)</span><span>-₱{discountAmount.toFixed(2)}</span></div>}
                <div className="flex justify-between text-muted-foreground"><span>VAT ({taxRate}%)</span><span>₱{tax.toFixed(2)}</span></div>
                <Separator />
                <div className="flex justify-between font-bold"><span>TOTAL</span><span className="text-primary">₱{total.toFixed(2)}</span></div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {PAYMENT_METHODS.slice(0, 3).map(pm => (
                  <button key={pm.value} onClick={() => setPaymentMethod(pm.value)} className={`min-h-11 rounded-lg border p-2 text-sm font-medium transition-colors ${paymentMethod === pm.value ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted'}`}>
                    {pm.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {PAYMENT_METHODS.slice(3).map(pm => (
                  <button key={pm.value} onClick={() => setPaymentMethod(pm.value)} className={`min-h-11 rounded-lg border p-2 text-sm font-medium transition-colors ${paymentMethod === pm.value ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted'}`}>
                    {pm.label}
                  </button>
                ))}
              </div>
              {paymentMethod === 'cash' && (
                <div className="space-y-1">
                  <Input placeholder="Amount tendered" className="h-11 text-base" type="number" value={amountTendered} onChange={e => setAmountTendered(e.target.value)} />
                  {change >= 0 && amountTendered && <p className="text-sm font-medium text-emerald-600">Change: ₱{change.toFixed(2)}</p>}
                </div>
              )}
              <Button className="h-12 w-full" onClick={handleCheckout} disabled={!operationalBranchId || cart.length === 0 || isSubmitting}>
                <Receipt className="mr-2 h-4 w-4" /> {isSubmitting ? 'Processing Sale…' : `Complete Sale · ₱${total.toFixed(2)}`}
              </Button>
              <Button variant="outline" className="h-11 w-full" onClick={() => setCart([])}>
                <RotateCcw className="mr-1.5 h-4 w-4" /> Clear Order
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* Receipt Modal */}
      <Dialog open={showReceipt} onOpenChange={setShowReceipt}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-sora text-center">Receipt</DialogTitle>
          </DialogHeader>
          {lastTransaction && (
            <div className="space-y-3 text-sm font-mono">
              <div className="text-center space-y-1">
                <p className="font-bold text-base font-sora">PANADERIA</p>
                <p className="text-xs text-muted-foreground">{lastTransaction.branch_name}</p>
                <p className="text-xs text-muted-foreground">{lastTransaction.transaction_date} {lastTransaction.transaction_time}</p>
                <p className="text-xs">TXN# {lastTransaction.transaction_number}</p>
              </div>
              <Separator />
              {lastTransaction.items.map(item => (
                <div key={item.product_id} className="flex justify-between text-xs">
                  <span>{item.product_name} x{item.quantity}</span>
                  <span>₱{item.subtotal.toFixed(2)}</span>
                </div>
              ))}
              <Separator />
              <div className="flex justify-between text-xs"><span>Subtotal</span><span>₱{lastTransaction.subtotal.toFixed(2)}</span></div>
              {lastTransaction.discount_amount > 0 && <div className="flex justify-between text-xs text-emerald-600"><span>Discount</span><span>-₱{lastTransaction.discount_amount.toFixed(2)}</span></div>}
              <div className="flex justify-between text-xs"><span>VAT</span><span>₱{lastTransaction.tax_amount.toFixed(2)}</span></div>
              <div className="flex justify-between font-bold"><span>TOTAL</span><span>₱{lastTransaction.total_amount.toFixed(2)}</span></div>
              {lastTransaction.payment_method === 'cash' && <>
                <div className="flex justify-between text-xs"><span>Tendered</span><span>₱{lastTransaction.amount_tendered.toFixed(2)}</span></div>
                <div className="flex justify-between text-xs"><span>Change</span><span>₱{lastTransaction.change_amount.toFixed(2)}</span></div>
              </>}
              <Separator />
              <p className="text-center text-xs text-muted-foreground">Points Earned: {lastTransaction.loyalty_points_earned}</p>
              <p className="text-center text-xs font-semibold">Thank you for your purchase!</p>
              <Button className="w-full mt-2" size="sm" onClick={() => setShowReceipt(false)}>Close</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
