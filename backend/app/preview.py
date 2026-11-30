from datetime import datetime, timedelta
from zoneinfo import ZoneInfo


def sample():
    today = datetime.now(ZoneInfo("Asia/Kolkata")).date()
    products = [
        ("rice","Rice","kg",35,37,50,40,["চাল","चावल","அரிசி","బియ్యం"]),
        ("oil","Mustard oil","L",12,116,150,10,["তেল","तेल","oil"]),
        ("dal","Toor dal","kg",6,98,130,10,["ডাল","दाल"]),
        ("sugar","Sugar","kg",54,36,48,12,["চিনি","चीनी"]),
        ("tea","Tea","pack",27,62,90,8,["চা","चाय"]),
        ("flour","Wheat flour","kg",42,27,38,15,["আটা","आटा","atta"]),
    ]
    def entry(i, kind, label, amount, age, payment, **extra):
        return {"id":f"sample-{i}", "kind":kind, "label":label, "amount":amount, "payment":payment,
                "occurred_on":str(today-timedelta(days=age)), **extra}
    expenses = {0:420, 2:550, 4:280}
    daily = []
    entries = []
    for age, (rice, oil) in enumerate(zip([12,15,17,13,14,8,11],[9,15,21,7,12,9,14])):
        sales = rice * 50 + oil * 150
        daily.append({"day":str(today-timedelta(days=age)), "sales":sales, "paid_sales":sales,
                      "cogs":rice*37+oil*116, "expenses":expenses.get(age,0)})
        entries.extend([entry(f"r{age}","sale","Rice",rice*50,age,"cash",product_id="rice",quantity=rice,unit_price=50),
                        entry(f"o{age}","sale","Mustard oil",oil*150,age,"upi",product_id="oil",quantity=oil,unit_price=150)])
        if age in expenses:
            entries.append(entry(f"e{age}","expense",{0:"Transport",2:"Shop supplies",4:"Delivery"}[age],expenses[age],age,"cash"))
        if age == 1:
            entries.append(entry("c","credit","Customer credit",1800,1,"credit",party="Ramesh Das"))
    balances = []
    for i, (side, party, age, outstanding) in enumerate([
        ("customer","Ramesh Das",4,1800), ("customer","Meena Devi",6,750),
        ("supplier","Bengal Wholesale",3,18000), ("supplier","City Distributors",6,13300),
    ]):
        balances.append({"id":f"sample-bill-{i}","side":side,"party":party,"due_on":str(today+timedelta(days=age)),"outstanding":outstanding})
    return {
        "shop":{"id":"sample","name":"Annapurna Kirana","is_demo":True,"created_at":str(today)}, "today":str(today),
        "cash":3500+sum(d["paid_sales"]-d["expenses"] for d in daily), "entries":entries, "daily":daily, "balances":balances,
        "demand":{"rice":78,"oil":78},
        "products":[dict(id=i,name=name,unit=unit,stock=stock,cost=cost,price=price,threshold=threshold,lead_days=3,aliases=aliases)
                    for i,name,unit,stock,cost,price,threshold,aliases in products],
    }

